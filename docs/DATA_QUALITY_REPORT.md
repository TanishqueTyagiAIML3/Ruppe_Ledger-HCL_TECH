# Ruppes_Budget_Tracker — Data Quality & Monthly Source CSV Reconciliation Report

- **Project:** Ruppes_Budget_Tracker (Project No. 9 — Banking & Finance, INR ₹)
- **Author:** Tanishque Tyagi (`tanishque30@gmail.com`)
- **GitHub Repository:** [https://github.com/TanishqueTyagiAIML3/Ruppes_Budget_Tracker.git](https://github.com/TanishqueTyagiAIML3/Ruppes_Budget_Tracker.git)
- **Dataset Window:** `2025-07` through `2026-06` (12 Monthly Cycles)
- **Verification Engine:** `python_project/expense_pipeline.py` & `python_project/reconcile_check.py`

---

## 1. Edge-Case Control Summary

| Audit Control | Raw Count | Cleaned Outcome | Financial Impact (INR) | Verification |
| :--- | ---: | :--- | ---: | :---: |
| **Exact Duplicate Postings** | 6 rows | Removed on `(date, LOWER(TRIM(description)), ROUND(amount, 2))` | ₹18,662 eliminated | **PASS** |
| **Dirty / Blank Categories** | 23 rows | 20 auto-mapped via `MERCHANT_CATEGORY_RULES`; 3 opaque peer transfers standardized as `Uncategorised` | ₹3,848 in canonical `Uncategorised` (`0.4%` share) | **PASS** |
| **Negative Refund Credits** | 16 rows | Preserved with `IS_REFUND = True`, `TXN_TYPE = 'REFUND'` | ₹26,663 credited against gross debits | **PASS** |
| **Month-End & Midnight Cutoffs** | 24 month-end rows | All 12 calendar month-ends (incl. `2026-02-28 23:59:59` & `2026-03-01 00:00:00`) kept in true wall-clock month | ₹0.00 drift across month transitions | **PASS** |
| **Source-to-Cleaned Parity** | 246 → 240 rows | `Cleaned Net == Raw Net − Duplicate Net == Gross − Refunds` | **₹0.00 variance** across all 12 months | **PASS** |

---

## 2. Month-by-Month Source CSV Reconciliation Table (`2025-07` to `2026-06`)

| Month | Txns | Raw Net (INR) | Dup Removed (INR) | Gross Spend (INR) | Refunds (INR) | Net Spend (INR) | Recon Variance | Monthly Budget | Utilization % | Budget Status |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **2025-07** | 20 | ₹86,645 | ₹3,398 | ₹85,875 | ₹2,628 | **₹83,247** | ₹0.00 | ₹95,000 | 87.6% | NEAR_LIMIT |
| **2025-08** | 20 | ₹87,164 | ₹0 | ₹90,332 | ₹3,168 | **₹87,164** | ₹0.00 | ₹95,000 | 91.8% | NEAR_LIMIT |
| **2025-09** | 20 | ₹90,732 | ₹2,880 | ₹89,468 | ₹1,616 | **₹87,852** | ₹0.00 | ₹95,000 | 92.5% | NEAR_LIMIT |
| **2025-10** | 20 | ₹1,07,746 | ₹0 | ₹1,10,887 | ₹3,141 | **₹1,07,746** | ₹0.00 | ₹95,000 | 113.4% | BREACHED |
| **2025-11** | 20 | ₹89,243 | ₹3,114 | ₹87,417 | ₹1,288 | **₹86,129** | ₹0.00 | ₹95,000 | 90.7% | NEAR_LIMIT |
| **2025-12** | 20 | ₹99,090 | ₹0 | ₹1,01,689 | ₹2,599 | **₹99,090** | ₹0.00 | ₹95,000 | 104.3% | BREACHED |
| **2026-01** | 20 | ₹92,482 | ₹2,825 | ₹91,306 | ₹1,649 | **₹89,657** | ₹0.00 | ₹95,000 | 94.4% | NEAR_LIMIT |
| **2026-02** | 20 | ₹84,143 | ₹0 | ₹84,982 | ₹839 | **₹84,143** | ₹0.00 | ₹95,000 | 88.6% | NEAR_LIMIT |
| **2026-03** | 20 | ₹1,04,614 | ₹3,021 | ₹1,05,066 | ₹3,473 | **₹1,01,593** | ₹0.00 | ₹95,000 | 106.9% | BREACHED |
| **2026-04** | 20 | ₹87,909 | ₹0 | ₹90,443 | ₹2,534 | **₹87,909** | ₹0.00 | ₹95,000 | 92.5% | NEAR_LIMIT |
| **2026-05** | 20 | ₹94,534 | ₹0 | ₹97,647 | ₹3,113 | **₹94,534** | ₹0.00 | ₹95,000 | 99.5% | NEAR_LIMIT |
| **2026-06** | 20 | ₹90,535 | ₹3,424 | ₹87,726 | ₹615 | **₹87,111** | ₹0.00 | ₹95,000 | 91.7% | NEAR_LIMIT |
| **TOTAL** | **240** | **₹11,14,837** | **₹18,662** | **₹11,22,838** | **₹26,663** | **₹10,96,175** | **₹0.00** | **₹11,40,000** | **96.2%** | **PASS** |

---

## 3. Edge-Case Verification Highlights

1. **Duplicate Elimination Proof:** Six exact webhook retry duplicates (`2025-07`, `2025-09`, `2025-11`, `2026-01`, `2026-03`, `2026-06`) totaling **₹18,662** were isolated and removed before warehouse loading. Subtracting `₹18,662` from `₹11,14,837` raw net equals **₹10,96,175** — exact `₹0.00` variance.
2. **Non-Leap Month-End Cutoff (`2026-02-28 23:59:59` vs `2026-03-01 00:00:00`):** Wall-clock parsing preserves `2026-02-28 23:59:59` (`JioFiber 300Mbps Broadband & Vi Postpaid`) inside `2026-02` and `2026-03-01 00:00:00` (`MyGate Rent Transfer`) inside `2026-03`, preventing false month-over-month volatility.
3. **Dirty Category Governance:** All 23 dirty raw inputs (`""`, `"   "`, `"NULL"`, `"N/A"`, `"uncategorized"`, `"Unknown"`, `"Uncategorised"`) were flagged with `was_uncategorised = True`. Known merchants (`20` rows) were auto-assigned to `Supermarket & Staples` or `Commute & Fuel`, while 3 opaque `Local Peer Settlement` rows were retained under canonical `Uncategorised` (`₹3,848`) for transparent audit review.
