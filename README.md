# Ruppes_Budget_Tracker — Personal Expense Tracker & Budget Dashboard

> **Project Specification:** Project No. 9 — *Personal Expense Tracker and Budget Dashboard*  
> **Domain:** Banking & Finance | **Currency:** Indian Rupee (`INR ₹`) | **Horizon:** 12 Monthly Cycles (`2025-07` to `2026-06`)  
> **Author:** Tanishque Tyagi (`tanishque30@gmail.com`)

## Project Links

- **GitHub Repository:** [https://github.com/TanishqueTyagiAIML3/Ruppes_Budget_Tracker.git](https://github.com/TanishqueTyagiAIML3/Ruppes_Budget_Tracker.git)
- **Demo Video Walkthrough:** [https://drive.google.com/drive/folders/18h9K4NZq2bP-kmEsjtjXF9OExF8NKDo4?usp=sharing](https://drive.google.com/drive/folders/18h9K4NZq2bP-kmEsjtjXF9OExF8NKDo4?usp=sharing)

**Ruppes_Budget_Tracker** is a multi-stack Banking & Finance Data Analyst solution that tracks personal INR (`₹`) household cash flows across 12 monthly cycles (`2025-07` to `2026-06`), resolves real-world ETL edge cases with exact `₹0.00` reconciliation variance, enforces monthly category budget ceilings (`₹95,000/month`, `₹11,40,000/year`) via Python and Oracle PL/SQL, and projects upcoming monthly outflow using Ordinary Least Squares (OLS) linear regression.

---

## Star-Schema / ER Diagram

The Oracle analytical warehouse (`oracle_sql/01_ddl_schema.sql`) implements a Star Schema separating transactional debits/refunds (`RBT_FACT_EXPENSES`) and monthly budget ceilings (`RBT_FACT_BUDGET`) from conformed dimensions (`RBT_DIM_DATE`, `RBT_DIM_CATEGORY`, `RBT_DIM_MERCHANT`) and PL/SQL governance alert logs (`RBT_BUDGET_ALERTS`).

![Ruppes_Budget_Tracker Star Schema ER Diagram](docs/er_star_schema.png)

> *Mermaid source:* [`docs/er_star_schema.mmd`](docs/er_star_schema.mmd) · Full architecture & KPI documentation: [`docs/PROJECT_DOCUMENTATION.md`](docs/PROJECT_DOCUMENTATION.md)

---

## Data Quality & Source CSV Reconciliation

Every ETL run (`python_project/expense_pipeline.py`), verification run (`python_project/reconcile_check.py`), and Oracle audit view (`VW_RBT_EDGE_CASE_AUDIT`) validates four core controls across the unified 246-row raw ledger (`240` cleaned rows):

| Control | Handling Rule | Verified 12-Month Result (`2025-07`–`2026-06`) |
| :--- | :--- | :--- |
| **Dirty / Uncategorised Labels** | Blank, whitespace, `NULL`, `N/A`, `Unknown`, and `uncategorized` rows are matched via merchant rules (`AUTO_MAPPED`); truly opaque peer settlements normalize cleanly to canonical `Uncategorised` | **23 dirty rows handled** (`20` auto-mapped + `3` canonical `Uncategorised` = `₹3,848`) |
| **Refund / Reversal Credits** | Negative INR amounts preserved (`IS_REFUND = 'Y'`, `TXN_TYPE = 'REFUND'`) via Oracle check constraint `CHK_RBT_REFUND_SIGN` & `BEFORE INSERT` trigger | **16 refunds preserved** (`₹26,663` credited across 12 months) |
| **Exact Duplicate Postings** | Removed on `(canonical_date, LOWER(TRIM(description)), ROUND(amount, 2))` and reconciled against source CSV totals | **6 duplicates removed** (`₹18,662` webhook retries eliminated) |
| **Month-End & Midnight Cutoffs** | Wall-clock `YYYY-MM-DD` keys (`RBT_DIM_DATE.IS_MONTH_END = 'Y'`) prevent `23:59:59`/`00:00:00` UTC month drift (including non-leap `2026-02-28`) | **24 month-end rows verified** across **12/12 months** (`10` midnight cutoffs) |
| **Source CSV Reconciliation** | `Cleaned Net − (Raw Net − Duplicate Value) == 0.00` AND `Gross Spend − Refunds == Net Spend` | **₹0.00 variance** across all 12 months (**PASS**) |

> Full month-by-month source CSV reconciliation table: [`docs/DATA_QUALITY_REPORT.md`](docs/DATA_QUALITY_REPORT.md)

---

## Executive Insights Summary

- **Annual Spend vs. Budget:** Gross spend of **₹11,22,838** minus **₹26,663** in merchant refunds yielded **₹10,96,175** net spend against the **₹11,40,000** annual ceiling (`96.2%` utilization, **₹43,825** net annual savings).
- **Spend Concentration:** *Home & Rent* (`33.0%`, `₹3,61,200`), *Supermarket & Staples* (`16.2%`, `₹1,77,829`), and *Retail & Apparel* (`13.7%`, `₹1,49,942`) account for **62.9%** of total net household outflow.
- **Budget Breach Distribution:** Across 96 budgeted category-months evaluated by `sp_rbt_audit_monthly_budget`, **27** were `BREACHED` (`>100%`), **50** were `NEAR_LIMIT` (`80%–100%`), and **19** were `WITHIN_BUDGET` (`<80%`), with **3 aggregate monthly breaches** (`2025-10` Diwali `₹1,07,746`, `2025-12` Holidays `₹99,090`, `2026-03` FY-End `₹1,01,593`).
- **Top Overrun Drivers:** Seasonal surges caused the largest single-month overruns in **2025-10 Retail & Apparel (`+₹12,476`, `192.4%`)**, **2025-12 Travel & Leisure (`+₹6,349`, `157.7%`)**, and **2026-03 Retail & Apparel (`+₹4,759`, `135.3%`)**.
- **OLS Run-Rate Projection:** Linear regression (`+₹220.55/mo` slope, `R² = 0.0107`) forecasts next-month spend at **₹92,781.48** (`97.7%` of the `₹95,000` ceiling — `NEAR_LIMIT`).

---

## Repository Structure

```text
.
├── python_project/                              # Standalone Python ETL, Reconciliation Suite & Dash Dashboard
│   ├── sample_expenses.csv                      # 12-month (246 raw rows) INR edge-case ledger (2025-07 to 2026-06)
│   ├── cleaned_expenses.csv                     # 240 reconciled transactions with edge-case audit flags
│   ├── reconciliation_summary.csv               # 12-month source CSV parity & budget breach table
│   ├── expenses.db                              # Synchronized SQLite analytical database
│   ├── expense_pipeline.py                      # Dual-engine (pandas + stdlib) ETL & SQLite loader
│   ├── reconcile_check.py                       # Standalone PASS/FAIL reconciliation & SQLite parity verifier
│   ├── dashboard_app.py                         # Interactive dark-mode Dash + Plotly dashboard
│   └── data_quality_report.md                   # Auto-generated ETL quality audit report
├── oracle_sql/                                  # Oracle 19c/21c/23ai Star-Schema & PL/SQL Warehouse
│   ├── 01_ddl_schema.sql                        # RBT_DIM_DATE, RBT_DIM_CATEGORY, RBT_DIM_MERCHANT, RBT_FACT_EXPENSES, RBT_FACT_BUDGET, RBT_BUDGET_ALERTS
│   ├── 02_load_data.sql                         # 9 categories, 365 dates, 27 merchants, 96 budgets, exact 240 INR transactions
│   ├── 03_plsql_budget_check.sql                # fn_rbt_category_net_spend, sp_rbt_audit_monthly_budget, trg_rbt_expenses_bi
│   ├── 04_views_and_queries.sql                 # VW_RBT_BUDGET_PERFORMANCE, VW_RBT_EDGE_CASE_AUDIT & 6 audit queries
│   └── 05_sample_reconciliation_and_breach_verify.sql # fn_rbt_normalize_category, sp_rbt_verify_envelope & SAVEPOINT trigger test
├── docs/                                        # Project Documentation, Data Quality, Insights, Demo Script & ER Diagram
├── powerbi/                                     # Power BI DAX Measure Spec & Dashboard Blueprint
├── lms_submission_files/                        # Ready-to-upload LMS deliverables (.csv, .xlsx, .pdf, .docx only)
├── scripts/build_lms_artifacts.ts               # Reproducible Excel/PDF/DOCX LMS package generator
├── server.ts                                    # Express server (PostgreSQL, Firebase Auth, Gemini AI endpoints)
└── src/                                         # React + TypeScript + Tailwind dark-mode dashboard & unit tests
```

---

## Quick Start Commands

### 1. Python ETL, Reconciliation & Dash Dashboard
```bash
cd python_project
python3 expense_pipeline.py --input sample_expenses.csv
python3 reconcile_check.py --raw sample_expenses.csv --cleaned cleaned_expenses.csv --db expenses.db
python3 dashboard_app.py   # http://127.0.0.1:8050
```

### 2. Oracle SQL & PL/SQL Warehouse
```sql
@oracle_sql/01_ddl_schema.sql
@oracle_sql/02_load_data.sql
@oracle_sql/03_plsql_budget_check.sql
@oracle_sql/04_views_and_queries.sql
@oracle_sql/05_sample_reconciliation_and_breach_verify.sql
```

### 3. Full-Stack Web App & Automated Tests
```bash
npm install
npm run lint
npm run build
npx tsx --test src/utils/analytics.test.ts src/utils/budgetGame.test.ts src/lib/gemini.test.ts
npm run dev   # http://localhost:3000
```
