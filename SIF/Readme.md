# Specialized Investment Fund comparison rules

## Advisor

Have 2 funds to invest

## Purpose

This folder documents how the Market Portfolio Analyser compares Indian Specialized Investment Funds (SIFs). SIFs are new, can use short and derivative exposure, may have restricted redemption windows and generally require a minimum investment of ₹10 lakh per investor at PAN level for an AMC. They should not be treated as substitutes for ordinary diversified mutual funds without checking suitability and liquidity.

The dashboard is informational, not personal investment advice.

## Source hierarchy

Use sources in this order:

1. SEBI SIF framework and subsequent circulars.
2. AMFI NAV history and scheme directory.
3. The scheme's SID, KIM, factsheet and AMC website.
4. [SIF360](https://www.sif360.com/) for discovery and secondary comparison.

As of 27 Nov 2026, the dashboard's scheme inventory and return fields come from SIF360 and have not been fully verified against AMFI and every AMC document. Until that verification is complete, no scheme can be labelled a top pick or shortlist.

## Categories

Compare schemes only with peers in the same category:

- Equity Long-Short
- Equity Ex-Top 100 Long-Short
- Hybrid Long-Short
- Active Asset Allocator Long-Short
- Sector Rotation Long-Short

Debt-oriented SIFs were not identified in the current inventory. Add a category only after confirming a launched scheme from primary documents.

## Minimum-history gate

A scheme needs at least **three complete calendar months** of live NAV history before it receives any comparison label.

- Calculate complete months from inception to the dataset's `asOf` date.
- If the `asOf` day is earlier than the inception day, do not count the current partial month.
- Do not copy a provider's populated “3M” field as proof that three complete calendar months exist.

History tiers:

| History | Dashboard treatment |
|---|---|
| Under 3 complete months | **No recommendation**; descriptive NAV and since-inception return only |
| 3 to under 6 complete months | **Provisional comparison**; explicitly marked as very short history |
| 6 months or more | **Comparable — verify** until primary-source and benchmark checks pass |

No SIF has a full market-cycle record. Passing the history gate is necessary but not evidence of suitability.

## Peer-comparison gate

- A category needs at least two schemes that pass the three-month gate.
- A category with one eligible scheme shows **No peer comparison**.
- Compare all eligible peers over the same common window, based on the youngest eligible scheme.
- Never compare returns across different SIF categories to select a winner.

## Recommendation labels

The dashboard uses these labels instead of “buy”:

- **No recommendation:** less than three complete months of history.
- **No peer comparison:** fewer than two eligible schemes in the category.
- **Provisional comparison:** three to under six months of history.
- **Comparable — verify:** at least six months, but one or more primary checks remain incomplete.
- **Shortlist:** permitted only after every verification and risk gate below passes.
- **No clear leader:** the leading schemes are too close to distinguish reliably.

## Requirements before a shortlist

All conditions must pass:

1. Daily NAV history matches AMFI.
2. Inception date, benchmark, minimum investment, TER, exit load, redemption frequency and riskometer match the latest SID or factsheet.
3. At least two schemes in the category have comparable history.
4. Performance is measured over the same dates.
5. The scheme beats its own SID benchmark as a total-return index over the common window.
6. Maximum drawdown and worst-month return are not materially worse than the category median.
7. No unexplained single-month NAV move exceeds 10%.
8. Liquidity terms and derivative exposure are acceptable for the intended use.

If a scheme fails source verification, cap its label at **Comparable — verify**, regardless of return.

## Choosing two funds from the Hybrid Long-Short guidance

The dashboard uses a two-role watchlist rather than selecting the two highest-return schemes:

1. **Lower-risk core / Arbitrage Plus: Altiva Hybrid Long-Short**
   - The guidance places Altiva in its lowest-risk strategy group.
   - Its early absolute and risk-adjusted results were stronger in the speaker's limited sample.
   - Suggested holding period: about 18 months or longer.
2. **Debt-oriented diversifier / Debt Plus: Arudha Hybrid Long-Short**
   - The guidance treats Arudha as an Income/Arbitrage or Debt Plus strategy rather than another Arbitrage Plus fund.
   - Its early drawdown was reported as smaller than the higher-risk iSIF comparison.
   - Suggested holding period: about 24 months or longer.

This pairing is shown as a **verification-required watchlist**, not a buy recommendation. It applies only to the Hybrid Long-Short category and deliberately combines different strategy roles. Before investing, verify both schemes' latest riskometers, SID terms, tax classification, redemption frequency, exit loads, derivative exposure and AMFI NAV history. Recalculate volatility, maximum drawdown and worst-month return over a common period. If those checks fail, remove the affected scheme rather than substituting the next-highest return.

## Comparison metrics

Use category percentile ranks rather than selecting the highest raw return:

- Return versus the scheme's own TRI benchmark.
- Maximum drawdown.
- Volatility.
- Worst-month return.
- Share of positive months.
- Direct-plan TER.
- AUM.
- Exit load and redemption frequency.
- Riskometer band.

If the top two composite scores are within one percentage point, show **No clear leader**.

Do not rank schemes using:

- Since-inception return alone.
- One-month return.
- Sharpe or Sortino ratios calculated from less than six months of observations.
- Regular-plan versus Direct-plan returns without adjusting for plan costs.
- Returns taken over different date windows.

## Data-quality stops

Exclude a figure from ranking when:

- Its source date is unavailable.
- It conflicts with another view from the same provider.
- The NAV base or corporate action is unexplained.
- A monthly move above 10% has not been checked against AMFI and the AMC.
- Benchmark data is a price index when the SID specifies a total-return index.

The current inventory contains reported anomalies that require review, including unusually large moves in some qsif Hybrid and Active Asset Allocator figures. These values may be displayed with a warning but must not determine a recommendation.

## Updating the dashboard

For every update:

1. Set the dataset `asOf` date.
2. Reconcile the full launched-scheme inventory against AMFI and AMC sites.
3. Refresh NAVs and calculate complete months from inception.
4. Verify scheme terms from current primary documents.
5. Calculate metrics over a common within-category window.
6. Record missing data and anomalies explicitly.
7. Keep schemes under three months visible but ineligible.
8. Update this document whenever a gate or category changes.
