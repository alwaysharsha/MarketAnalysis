# Retirment calculator

## Input
- DOB or Current age
- Approx year of retirment
- Inflation
- Current value of investment
- Option to add multiple goals like (Vacation, Child marriage, Child eductation, etc)
- Approx CAGR of growth of investment
- Monthly SIP value with Step up %
- Monthly Withdrawal amount until the age?

## Output

Dynamic html page where we can enter the input and calculate the total corpurse along with simple visualization and data in table format.

## Implementation

Open [index.html](./index.html) in a browser (no build step; Chart.js loads from CDN).

Extras beyond the basic inputs:
- Separate pre/post-retirement CAGR, other retirement income (pension/rent), approx. tax gross-up
- Per-goal inflation rate and quick-add goal presets
- Solvers: required starting SIP, max sustainable monthly withdrawal, earliest possible retirement age
- Required corpus vs projected corpus (gap/surplus), depletion age warning
- Charts: corpus over time (nominal & today's value), yearly cash flows, invested vs growth
- What-if grid across CAGR and inflation
- Year-by-year table, CSV export, shareable link, inputs auto-saved in the browser

## Design decisions

### Other monthly income in retirement (pension / rent / annuity)
- Entered as a monthly amount and subtracted from the monthly withdrawal; only the net is drawn from the corpus (never below 0).
- Checkbox **"Increase other income yearly with inflation"**:
  - Checked: income grows yearly (from today) at its own **Other income growth %**, separate from the general inflation used for withdrawals.
  - Unchecked: income stays fixed at the entered amount for the whole plan (no inflation increase).
- Withdrawal and other income are inflated independently, so the net draw is `max(0, inflated withdrawal − grown income)` each month.
- "Sustainable withdrawal" solves for the maximum total monthly spend (today's ₹) including other income.

### Liabilities (loans)
- Each loan has: name, outstanding amount, monthly EMI and interest rate; it amortises monthly until paid off.
- EMIs **before retirement** are assumed to be paid from salary and do not affect the corpus.
- EMIs **after retirement** are drawn from the corpus (with the same tax gross-up as withdrawals) and included in the required corpus.
- Optional checkbox **"Pay off remaining loans from corpus at retirement"** settles the outstanding balance as a lump sum in the retirement month.
- Output: Liabilities card (outstanding today, debt-free age, amount paid from corpus), net worth (corpus − outstanding), a Loans column in the table/CSV and in the cash-flow chart.
- If an EMI doesn't cover the monthly interest, the loan is flagged as never closing.