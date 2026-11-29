"""Publish recent market closes and institutional flows for the static dashboard."""

import argparse
import csv
import json
import math
from calendar import monthrange
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ARCHIVE = 'https://archives.nseindia.com/content/indices'
INDICES = {
    'Nifty 50': 'nifty',
    'Nifty Smallcap 250': 'small',
    'Nifty Midcap 150': 'mid',
    'Nifty Bank': 'bank',
    'India VIX': 'vix',
}
US_INDICES = {
    'sp500': ('SP500', 's-and-p-500.csv'),
    'nasdaq': ('NASDAQCOM', 'nasdaq-composite.csv'),
}
FRED_CSV = 'https://fred.stlouisfed.org/graph/fredgraph.csv'
NSE_FLOWS = 'https://www.nseindia.com/api/fiidiiTradeReact'
HISTORICAL_FLOWS = 'https://api.moneycontrol.com/swiftapi/v1/fii_dii/cash'
FLOW_SERIES = {
    'FII/FPI': ('fii', 'fii-net-flow.csv'),
    'DII': ('dii', 'dii-net-flow.csv'),
}
IST = timezone(timedelta(hours=5, minutes=30))
HISTORY_YEARS = 5
FIELDS = ('date', *INDICES.values(), 'pe')
SERIES_FILES = {
    'nifty': 'nifty-50.csv',
    'small': 'nifty-smallcap-250.csv',
    'mid': 'nifty-midcap-150.csv',
    'bank': 'nifty-bank.csv',
    'vix': 'india-vix.csv',
    'pe': 'nifty-50-pe.csv',
    **{key: filename for key, (_, filename) in US_INDICES.items()},
    **{key: filename for key, filename in FLOW_SERIES.values()},
}
SCRIPT_PREFIX = 'document.currentScript.marketHistory = '


def parse_report(lines, day):
    row = {'date': day.isoformat()}
    # Some older reports use US month-day order; the archive filename supplies the session date.
    report_dates = {day.strftime('%d-%m-%Y'), day.strftime('%m-%d-%Y')}
    for record in csv.DictReader(lines):
        symbol = INDICES.get(record['Index Name'].strip())
        if not symbol:
            continue
        if record['Index Date'].strip() not in report_dates or symbol in row:
            raise ValueError(f'{day}: invalid date or duplicate {symbol} in NSE report')
        row[symbol] = float(record['Closing Index Value'])
        if symbol == 'nifty':
            row['pe'] = float(record['P/E'])
    if not all(0 < row.get(key, 0) < float('inf') for key in (*INDICES.values(), 'pe')):
        raise ValueError(f'{day}: incomplete or invalid NSE report')
    return row


def fetch_report(day):
    url = f'{ARCHIVE}/ind_close_all_{day:%d%m%Y}.csv'
    try:
        with urlopen(url, timeout=15) as response:
            return parse_report(response.read().decode('utf-8-sig').splitlines(), day)
    except HTTPError as error:
        if error.code == 404:
            return None  # The archive has no report for this date.
        raise


def fetch_us_index(series_id, start, today):
    query = urlencode({'id': series_id, 'cosd': start.isoformat(), 'coed': today.isoformat()})
    with urlopen(f'{FRED_CSV}?{query}', timeout=30) as response:
        reader = csv.DictReader(response.read().decode('utf-8-sig').splitlines())
        if reader.fieldnames != ['observation_date', series_id]:
            raise ValueError(f'{series_id}: unexpected FRED response headers')
        values = {}
        for record in reader:
            raw = record[series_id].strip()
            if not raw or raw == '.':
                continue
            day = date.fromisoformat(record['observation_date'])
            value = float(raw)
            if day in values or not 0 < value < float('inf'):
                raise ValueError(f'{series_id}: duplicate date or invalid value for {day}')
            values[day] = value
    if len(values) < HISTORY_YEARS * 225:
        raise ValueError(f'{series_id}: insufficient {HISTORY_YEARS}-year history ({len(values)} sessions)')
    return values


def fetch_latest_institutional_flows():
    request = Request(NSE_FLOWS, headers={
        'Accept': 'application/json,text/plain,*/*',
        'Referer': 'https://www.nseindia.com/reports/fii-dii',
        'User-Agent': 'Mozilla/5.0',
    })
    with urlopen(request, timeout=30) as response:
        records = json.load(response)
    values = {}
    for record in records:
        series = FLOW_SERIES.get(record.get('category'))
        if not series:
            continue
        day = datetime.strptime(record['date'], '%d-%b-%Y').date()
        value = float(record['netValue'].replace(',', ''))
        key = series[0]
        if key in values or not math.isfinite(value):
            raise ValueError(f'{day}: duplicate or invalid {key} flow')
        values[key] = (day, value)
    if set(values) != {series[0] for series in FLOW_SERIES.values()}:
        raise ValueError('NSE response did not include both FII/FPI and DII activity')
    return values


def read_varint(data, offset):
    value = 0
    shift = 0
    while True:
        if offset >= len(data) or shift > 63:
            raise ValueError('invalid protobuf varint')
        byte = data[offset]
        offset += 1
        value |= (byte & 0x7f) << shift
        if byte < 0x80:
            return value, offset
        shift += 7


def read_protobuf_fields(data):
    offset = 0
    while offset < len(data):
        tag, offset = read_varint(data, offset)
        field, wire_type = tag >> 3, tag & 7
        if wire_type == 0:
            value, offset = read_varint(data, offset)
        elif wire_type == 2:
            size, offset = read_varint(data, offset)
            value = data[offset:offset + size]
            offset += size
            if len(value) != size:
                raise ValueError('truncated protobuf field')
        else:
            raise ValueError(f'unsupported protobuf wire type {wire_type}')
        yield field, value


def parse_historical_flows(data):
    response = dict(read_protobuf_fields(data))
    if response.get(1) != 1 or 3 not in response:
        raise ValueError('Moneycontrol returned an unsuccessful flow response')
    values = {}
    for field, payload in read_protobuf_fields(response[3]):
        if field != 1:
            continue
        record = {key: value.decode('utf-8') for key, value in read_protobuf_fields(payload)}
        day = date.fromisoformat(record[1])
        flows = {
            'fii': float(record[4].replace(',', '')),
            'dii': float(record[7].replace(',', '')),
        }
        if day in values or not all(math.isfinite(value) for value in flows.values()):
            raise ValueError(f'{day}: duplicate or invalid historical flow')
        values[day] = flows
    return values


def fetch_historical_flow_window(start, end):
    query = urlencode({'section': 'daily', 'startDate': start.isoformat(), 'endDate': end.isoformat()})
    request = Request(f'{HISTORICAL_FLOWS}?{query}', headers={'User-Agent': 'Mozilla/5.0'})
    with urlopen(request, timeout=30) as response:
        return parse_historical_flows(response.read())


def fetch_historical_flows(start, end):
    windows = []
    cursor = start
    while cursor <= end:
        window_end = min(cursor + timedelta(days=28), end)
        windows.append((cursor, window_end))
        cursor = window_end + timedelta(days=1)
    values = {}
    with ThreadPoolExecutor(max_workers=5) as pool:
        for result in pool.map(lambda window: fetch_historical_flow_window(*window), windows):
            for day, flows in result.items():
                if day in values:
                    raise ValueError(f'{day}: duplicate historical flow across response windows')
                values[day] = flows
    return values


def read_history(output):
    rows = {}
    for key, name in SERIES_FILES.items():
        path = output / 'series' / name
        if not path.exists():
            continue
        with path.open(encoding='utf-8-sig', newline='') as source:
            reader = csv.DictReader(source)
            if reader.fieldnames != ['date', 'value']:
                raise ValueError(f'{path}: expected date,value headers')
            for record in reader:
                day = date.fromisoformat(record['date'])
                value = float(record['value'])
                row = rows.setdefault(day, {'date': day.isoformat()})
                if key in row or not math.isfinite(value) or (key not in {'fii', 'dii'} and value <= 0):
                    raise ValueError(f'{path}:{reader.line_num}: duplicate date or invalid value')
                row[key] = value
    return rows


def refresh(output, today):
    year = today.year - HISTORY_YEARS
    start = today.replace(year=year, day=min(today.day, monthrange(year, today.month)[1]))
    rows = read_history(output)
    oldest = min(rows, default=today + timedelta(days=1))
    latest = max(rows, default=start - timedelta(days=1))
    # Recheck missing recent dates for late publications, but do not download stored closes.
    retry_from = max(start, min(latest - timedelta(days=6), today))
    days = (start + timedelta(days=i) for i in range((today - start).days + 1))
    days = sorted((day for day in days if len(rows.get(day, {})) < len(FIELDS)
                   and (day in rows or day >= retry_from or (oldest > start + timedelta(days=7) and day < oldest))),
                  reverse=True)

    def fetch(day):
        try:
            return fetch_report(day), None
        except (OSError, ValueError, KeyError) as error:
            return None, error

    error = None
    added = 0
    with ThreadPoolExecutor(max_workers=5) as pool:
        for offset in range(0, len(days), 20):
            batch = days[offset:offset + 20]
            for day, (row, failure) in zip(batch, pool.map(fetch, batch)):
                if row and (not error or day >= retry_from):
                    saved = rows.setdefault(day, {})
                    for key, value in row.items():
                        saved.setdefault(key, value)
                    added += 1
                if failure:
                    print(f'{day}: NSE download failed: {failure}')
                    error = failure
            if error:
                break

    us_error = None
    us_added = 0
    for key, (series_id, _) in US_INDICES.items():
        try:
            values = fetch_us_index(series_id, start, today)
            for day, value in values.items():
                if day not in rows or key in rows[day]:
                    continue
                rows[day][key] = value
                us_added += 1
        except (OSError, ValueError, KeyError) as failure:
            print(f'{series_id}: FRED download failed: {failure}')
            us_error = failure

    flow_error = None
    flow_added = 0
    try:
        stored_flows = [day for day, row in rows.items() if all(key in row for key, _ in FLOW_SERIES.values())]
        flow_start = start
        if (len(stored_flows) >= HISTORY_YEARS * 225
                and min(stored_flows) - start <= timedelta(days=7)):
            flow_start = max(start, today - timedelta(days=35))
        for day, flows in fetch_historical_flows(flow_start, today).items():
            if day not in rows:
                continue
            for key, value in flows.items():
                if rows[day].get(key) != value:
                    rows[day][key] = value
                    flow_added += 1
        for key, (day, value) in fetch_latest_institutional_flows().items():
            if day not in rows:
                raise ValueError(f'{day}: institutional flow has no matching NSE index session')
            if rows[day].get(key) != value:
                if key in rows[day]:
                    print(f'{day}: {key} historical value {rows[day][key]} replaced by NSE value {value}')
                rows[day][key] = value
                flow_added += 1
    except (OSError, ValueError, KeyError, TypeError, json.JSONDecodeError) as failure:
        print(f'NSE institutional flow download failed: {failure}')
        flow_error = failure

    retained = [rows[day] for day in sorted(rows) if start <= day <= today]
    if retained and (added or us_added or flow_added or len(retained) != len(rows)):
        write_history(output, retained)
    result = [row for row in retained if all(key in row for key in FIELDS)]
    if result:
        write_chart_data(output / 'market-data.js', result)
    if error:
        raise RuntimeError(f'NSE refresh interrupted; {len(result)} saved sessions available, {added} added') from error
    if us_error:
        raise RuntimeError(f'US index refresh interrupted; {len(result)} NSE sessions saved, {us_added} US closes added') from us_error
    if flow_error:
        raise RuntimeError(f'Institutional flow refresh interrupted; {len(result)} NSE sessions saved') from flow_error
    if (len(result) < HISTORY_YEARS * 225 or date.fromisoformat(result[0]['date']) - start > timedelta(days=7)
            or today - date.fromisoformat(result[-1]['date']) > timedelta(days=7)):
        raise RuntimeError(f'NSE archive returned insufficient {HISTORY_YEARS}-year history; {len(result)} sessions retained')
    for key in US_INDICES:
        available = [row for row in result if key in row]
        if len(available) < HISTORY_YEARS * 225:
            raise RuntimeError(f'{key}: insufficient aligned history ({len(available)} sessions)')
    for key, _ in FLOW_SERIES.values():
        available = [row for row in result if key in row]
        if (len(available) < HISTORY_YEARS * 225
                or date.fromisoformat(available[0]['date']) - start > timedelta(days=7)):
            raise RuntimeError(f'{key}: insufficient aligned history ({len(available)} sessions)')
    print(f"Saved {len(result)} market sessions through {result[-1]['date']} "
          f"({added} NSE reports, {us_added} US closes and {flow_added} institutional flows added)")


def write_history(output, result):
    folder = output / 'series'
    folder.mkdir(parents=True, exist_ok=True)
    for key, name in SERIES_FILES.items():
        path = folder / name
        temporary = path.with_suffix('.csv.tmp')
        with temporary.open('w', encoding='utf-8', newline='') as target:
            writer = csv.writer(target, lineterminator='\n')
            writer.writerow(('date', 'value'))
            writer.writerows((row['date'], row[key]) for row in result if key in row)
        temporary.replace(path)


def write_chart_data(output, result):
    temporary = output.with_suffix('.js.tmp')
    content = json.dumps(result, separators=(',', ':'))
    temporary.write_text(SCRIPT_PREFIX + content + ';\n', encoding='utf-8')
    temporary.replace(output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', nargs='?', type=Path, help='Directory for the series CSVs and generated chart data',
                        default=Path(__file__).resolve().parents[1])
    refresh(parser.parse_args().output, datetime.now(IST).date())
