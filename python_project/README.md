# Ruppes_Budget_Tracker — Python ETL, Reconciliation & Dash Dashboard

Standalone Python implementation for **Project No. 9: Personal Expense Tracker and Budget Dashboard (Banking & Finance, INR ₹)** authored by **Tanishque Tyagi** (`tanishque30@gmail.com`).

## Dataset Scope (`2025-07` to `2026-06`)

- **Raw CSV (`sample_expenses.csv`):** 246 rows across 12 monthly cycles (July 2025 – June 2026)
- **Cleaned CSV (`cleaned_expenses.csv`):** 240 unique transactions after removing 6 exact duplicate webhook postings
- **Monthly Budget Envelope:** ₹95,000 / month across 8 categories (₹11,40,000 / year)
- **Edge Cases Built-In & Verified:**
  1. **Uncategorised / Dirty Labels:** 23 raw dirty/blank rows (`""`, `"   "`, `"NULL"`, `"N/A"`, `"uncategorized"`, `"Unknown"`, `"Uncategorised"`) — 20 auto-mapped via merchant rules and 3 opaque peer settlements normalised cleanly to canonical `Uncategorised`
  2. **Refund Credits:** 16 negative INR reversal entries preserved for exact Net Spend (`Gross − Refunds == Net`)
  3. **Month-End Boundaries:** All 12 calendar month-ends (`2025-07-31` through `2026-06-30`, including non-leap `2026-02-28 23:59:59` and `2026-03-01 00:00:00`) parsed as wall-clock calendar dates with ₹0.00 drift

## Quick Start

```bash
cd python_project
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 1. Run ETL pipeline on sample_expenses.csv (generates cleaned_expenses.csv, reconciliation_summary.csv, expenses.db)
python3 expense_pipeline.py --input sample_expenses.csv

# 2. Run independent PASS/FAIL reconciliation & SQLite parity check
python3 reconcile_check.py --raw sample_expenses.csv --cleaned cleaned_expenses.csv --db expenses.db

# 3. Launch the interactive dark-mode Dash & Plotly dashboard
python3 dashboard_app.py         # Opens http://127.0.0.1:8050
```
