# Ruppes_Budget_Tracker — Automated Data Quality & Reconciliation Audit

- **Engine:** Python stdlib (csv/decimal/sqlite3)
- **Horizon:** `2025-07` to `2026-06` (12 months)
- **Raw Records Ingested:** `246`
- **Exact Duplicates Removed:** `6` (₹18,662)
- **Cleaned Records Loaded:** `240`
- **Dirty / Uncategorised Handled:** `23` (`20` auto-mapped, `3` canonical `Uncategorised`)
- **Refund Reversals Preserved:** `16` (₹26,663 credited)
- **Month-End Boundary Rows:** `24` across `12/12` calendar months
- **Reconciliation Result:** `PASS (₹0.00 variance)`

## Monthly Source CSV Reconciliation Table

| Month | Txns | Raw Net | Dup Removed | Gross Spend | Refunds | Net Spend | Variance | Budget | Util % | Status |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| 2025-07 | 20 | ₹86,645 | ₹3,398 | ₹85,875 | ₹2,628 | ₹83,247 | ₹0 | ₹95,000 | 87.6% | NEAR_LIMIT |
| 2025-08 | 20 | ₹87,164 | ₹0 | ₹90,332 | ₹3,168 | ₹87,164 | ₹0 | ₹95,000 | 91.8% | NEAR_LIMIT |
| 2025-09 | 20 | ₹90,732 | ₹2,880 | ₹89,468 | ₹1,616 | ₹87,852 | ₹0 | ₹95,000 | 92.5% | NEAR_LIMIT |
| 2025-10 | 20 | ₹1,07,746 | ₹0 | ₹1,10,887 | ₹3,141 | ₹1,07,746 | ₹0 | ₹95,000 | 113.4% | BREACHED |
| 2025-11 | 20 | ₹89,243 | ₹3,114 | ₹87,417 | ₹1,288 | ₹86,129 | ₹0 | ₹95,000 | 90.7% | NEAR_LIMIT |
| 2025-12 | 20 | ₹99,090 | ₹0 | ₹1,01,689 | ₹2,599 | ₹99,090 | ₹0 | ₹95,000 | 104.3% | BREACHED |
| 2026-01 | 20 | ₹92,482 | ₹2,825 | ₹91,306 | ₹1,649 | ₹89,657 | ₹0 | ₹95,000 | 94.4% | NEAR_LIMIT |
| 2026-02 | 20 | ₹84,143 | ₹0 | ₹84,982 | ₹839 | ₹84,143 | ₹0 | ₹95,000 | 88.6% | NEAR_LIMIT |
| 2026-03 | 20 | ₹1,04,614 | ₹3,021 | ₹1,05,066 | ₹3,473 | ₹1,01,593 | ₹0 | ₹95,000 | 106.9% | BREACHED |
| 2026-04 | 20 | ₹87,909 | ₹0 | ₹90,443 | ₹2,534 | ₹87,909 | ₹0 | ₹95,000 | 92.5% | NEAR_LIMIT |
| 2026-05 | 20 | ₹94,534 | ₹0 | ₹97,647 | ₹3,113 | ₹94,534 | ₹0 | ₹95,000 | 99.5% | NEAR_LIMIT |
| 2026-06 | 20 | ₹90,535 | ₹3,424 | ₹87,726 | ₹615 | ₹87,111 | ₹0 | ₹95,000 | 91.7% | NEAR_LIMIT |
