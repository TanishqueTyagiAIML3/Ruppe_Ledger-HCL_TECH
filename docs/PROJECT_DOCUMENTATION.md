# Ruppes_Budget_Tracker — Project Documentation & Architecture Specification

- **Project Title:** Project No. 9 — Personal Expense Tracker and Budget Dashboard (`Ruppes_Budget_Tracker`)
- **Domain:** Banking & Finance (Personal Household Cash-Flow Management)
- **Reporting Currency:** Indian Rupee (`INR ₹`)
- **Analysis Window:** `2025-07-01` to `2026-06-30` (12 Complete Monthly Billing Cycles, 365 Calendar Days)
- **Author:** Tanishque Tyagi (`tanishque30@gmail.com`)
- **GitHub Repository:** [https://github.com/TanishqueTyagiAIML3/Ruppes_Budget_Tracker.git](https://github.com/TanishqueTyagiAIML3/Ruppes_Budget_Tracker.git)
- **Demo Video Walkthrough:** [https://drive.google.com/drive/folders/18h9K4NZq2bP-kmEsjtjXF9OExF8NKDo4?usp=sharing](https://drive.google.com/drive/folders/18h9K4NZq2bP-kmEsjtjXF9OExF8NKDo4?usp=sharing)

---

## 1. Business Context & Objectives

Indian urban households routinely transact across five fragmented payment channels (`UPI-GPay`, `UPI-PhonePe`, `HDFC-CC`, `ICICI-DC`, and `NACH-AutoPay`). Without unified reconciliation, raw bank statements produce three persistent reporting distortions:
1. **Unclassified Outflows:** Blank, `NULL`, `N/A`, or `Unknown` statement category tags distort category budget totals.
2. **Inflated Gross Spend:** Merchant refunds and order reversals must reduce Net Spend without erasing debit history.
3. **Month-End Boundary Drift:** Transactions posted on `23:59:59` of the last day of a month (e.g., non-leap `2026-02-28 23:59:59`) or `00:00:00` of the 1st can shift into the wrong calendar month if converted across UTC timezones.

**Ruppes_Budget_Tracker** solves all three problems consistently across four synchronized layers: Python ETL (`python_project/`), Oracle Star-Schema SQL/PL-SQL (`oracle_sql/`), Power BI DAX (`powerbi/`), and a live React + TypeScript + Express dashboard (`src/`).

---

## 2. Monthly Budget Ceiling Structure (`₹95,000 / Month` | `₹11,40,000 / Year`)

| Category | Spend Group | Essential | Monthly Ceiling (INR) | Annual Ceiling (INR) |
| :--- | :--- | :---: | ---: | ---: |
| **Home & Rent** | Needs | Yes | ₹30,000 | ₹3,60,000 |
| **Supermarket & Staples** | Needs | Yes | ₹15,000 | ₹1,80,000 |
| **Retail & Apparel** | Wants | No | ₹13,500 | ₹1,62,000 |
| **Travel & Leisure** | Wants | No | ₹11,000 | ₹1,32,000 |
| **Food & Cafes** | Wants | No | ₹8,000 | ₹96,000 |
| **Commute & Fuel** | Needs | Yes | ₹7,500 | ₹90,000 |
| **Bills & Recharge** | Needs | Yes | ₹5,500 | ₹66,000 |
| **Medical & Wellness** | Health | Yes | ₹4,500 | ₹54,000 |
| **Uncategorised** *(Audit Bucket)* | Audit | No | ₹0 | ₹0 |
| **Total Monthly / Annual Envelope** | — | — | **₹95,000** | **₹11,40,000** |

---

## 3. Core KPI Definitions & Formulas

| Metric | Mathematical Formula | Governance Threshold |
| :--- | :--- | :--- |
| **Gross Spend** | `SUM(amount WHERE amount > 0)` | Tracks total debit outflow before returns |
| **Refund Credits** | `SUM(ABS(amount) WHERE amount < 0)` | Tracked separately; never dropped |
| **Net Spend** | `SUM(amount) = Gross Spend − Refund Credits` | Primary basis for budget evaluation |
| **Budget Variance** | `Net Spend − Budget Ceiling` | Negative = savings; Positive = overrun |
| **Budget Utilization %** | `(Net Spend / Budget Ceiling) × 100` | `>100%` BREACHED · `80–100%` NEAR_LIMIT · `<80%` WITHIN_BUDGET |
| **Reconciliation Variance** | `Cleaned Net − (Raw Net − Duplicate Net)` | Must equal **₹0.00** for every month |
| **OLS Trend Forecast** | `y_hat = intercept + slope × t` | Projects next billing cycle net spend |

---

## 4. Oracle Star-Schema Architecture

The analytical warehouse (`oracle_sql/01_ddl_schema.sql`) uses 6 normalized Star-Schema tables:
- **`RBT_DIM_DATE` (365 rows):** Calendar dimension spanning `2025-07-01` to `2026-06-30` with `DATE_KEY (YYYYMMDD)` and `IS_MONTH_END ('Y'/'N')`.
- **`RBT_DIM_CATEGORY` (9 rows):** 8 budgeted spending categories plus canonical `Uncategorised` audit bucket.
- **`RBT_DIM_MERCHANT` (27 rows):** Standardized Indian billers and retail merchants mapped to default payment channels and categories.
- **`RBT_FACT_BUDGET` (96 rows):** 12 monthly ceilings × 8 budgeted categories totaling `₹95,000/month`.
- **`RBT_FACT_EXPENSES` (240 rows):** Reconciled INR ledger enforcing `CHK_RBT_REFUND_SIGN` (`IS_REFUND='Y'` iff `AMOUNT_INR < 0`).
- **`RBT_BUDGET_ALERTS` (96 rows):** Governance audit output populated by PL/SQL procedure `sp_rbt_audit_monthly_budget`.

---

## 5. Multi-Layer Single-Source-of-Truth Parity

| Layer | Input / Records | Gross Spend (INR) | Refunds (INR) | Net Spend (INR) | Variance |
| :--- | :--- | ---: | ---: | ---: | ---: |
| **Python ETL CSVs** | 246 raw → 240 cleaned | ₹11,22,838 | ₹26,663 | ₹10,96,175 | **₹0.00 (PASS)** |
| **SQLite Warehouse (`expenses.db`)** | 240 cleaned rows | ₹11,22,838 | ₹26,663 | ₹10,96,175 | **₹0.00 (PASS)** |
| **Oracle SQL (`02_load_data.sql`)** | 240 cleaned rows | ₹11,22,838 | ₹26,663 | ₹10,96,175 | **₹0.00 (PASS)** |
| **Web Application (`src/utils/expensePipeline.ts`)** | 246 raw → 240 cleaned | ₹11,22,838 | ₹26,663 | ₹10,96,175 | **₹0.00 (PASS)** |
