# Ruppes_Budget_Tracker — Power BI Executive Dashboard Specification & DAX Blueprint

- **Target Workbook:** `powerbi/Ruppes_Budget_Tracker_Dashboard.pbix`
- **Project:** Project No. 9 — Personal Expense Tracker and Budget Dashboard (Banking & Finance, INR ₹)
- **Author:** Tanishque Tyagi (`tanishque30@gmail.com`)
- **Data Sources:** `python_project/cleaned_expenses.csv` (240 rows) & `python_project/reconciliation_summary.csv` (12 months, `2025-07` to `2026-06`), or direct Oracle connection to `RBT_DIM_*` / `RBT_FACT_*` Star Schema.

---

## 1. Semantic Data Model & Relationships

Import `cleaned_expenses.csv` as `RBT_Fact_Expenses`, generate a `RBT_Dim_Date` calendar table (`2025-07-01` to `2026-06-30`), and create a `RBT_Dim_Budget` table containing the 8 monthly ceilings (`₹95,000/month`) plus `Uncategorised` (`₹0`).

| From Table (Many) | To Table (One) | Join Key | Cardinality | Filter Direction |
| :--- | :--- | :--- | :---: | :---: |
| `RBT_Fact_Expenses[date]` | `RBT_Dim_Date[Date]` | Date (`YYYY-MM-DD`) | Many-to-One (`*:1`) | Single |
| `RBT_Fact_Expenses[category]` | `RBT_Dim_Budget[Category]` | Category Name | Many-to-One (`*:1`) | Single |

---

## 2. Verified Core DAX Measures (INR `₹`)

```dax
Gross Spend (INR) =
CALCULATE(
    SUM(RBT_Fact_Expenses[amount]),
    RBT_Fact_Expenses[amount] > 0
)

Refund Credits (INR) =
ABS(
    CALCULATE(
        SUM(RBT_Fact_Expenses[amount]),
        RBT_Fact_Expenses[amount] < 0
    )
)

Net Spend (INR) =
SUM(RBT_Fact_Expenses[amount])

Allocated Budget (INR) =
VAR ActiveMonths = DISTINCTCOUNT(RBT_Fact_Expenses[billing_month])
RETURN
    SUM(RBT_Dim_Budget[Monthly_Ceiling_INR]) * ActiveMonths

Budget Variance (INR) =
[Net Spend (INR)] - [Allocated Budget (INR)]

Budget Utilization % =
DIVIDE([Net Spend (INR)], [Allocated Budget (INR)], 0)

Budget Status =
VAR Util = [Budget Utilization %]
RETURN
    SWITCH(
        TRUE(),
        [Allocated Budget (INR)] = 0, "AUDIT_ONLY",
        Util > 1, "BREACHED",
        Util >= 0.80, "NEAR_LIMIT",
        "WITHIN_BUDGET"
    )

Reconciliation Check =
VAR Diff = ABS([Net Spend (INR)] - ([Gross Spend (INR)] - [Refund Credits (INR)]))
RETURN
    IF(Diff < 0.01, "PASS (₹0.00)", "FAIL")

Uncategorised Rows Audited =
CALCULATE(
    COUNTROWS(RBT_Fact_Expenses),
    RBT_Fact_Expenses[was_uncategorised] = TRUE()
)

Month-End Boundary Rows =
CALCULATE(
    COUNTROWS(RBT_Fact_Expenses),
    RBT_Fact_Expenses[is_month_end] = TRUE()
)
```

---

## 3. Recommended 3-Page Report Layout (Dark Slate & Cyan Theme)

### Page 1 — Executive Budget Overview
- **Header & Slicers:** `billing_month` slicer (`2025-07`–`2026-06`), `category` dropdown, `payment_method` filter (`UPI-GPay`, `UPI-PhonePe`, `HDFC-CC`, `ICICI-DC`, `NACH-AutoPay`).
- **Top KPI Strip (5 Cards):** `Net Spend (INR)` (`₹10,96,175`), `Gross Spend (INR)` (`₹11,22,838`), `Refund Credits (INR)` (`₹26,663`), `Allocated Budget (INR)` (`₹11,40,000`), `Budget Utilization %` (`96.2%`).
- **Line & Clustered Column Chart:** Monthly `Net Spend (INR)` bars conditionally colored (`#F43F5E` when `> ₹95,000`, `#06B6D4` otherwise) with a dashed `#F59E0B` constant line at `₹95,000`.
- **Donut Chart:** Spend share by `category` highlighting `Home & Rent (33.0%)`, `Supermarket & Staples (16.2%)`, and `Retail & Apparel (13.7%)`.

### Page 2 — Category Budget Breach Drill-Down Matrix
- **Matrix Visual:** Rows = `Category`, Columns = `billing_month`, Values = `Net Spend (INR)` & `Budget Utilization %`.
- **Conditional Formatting Rules:** Background `#FEE2E2` / text `#991B1B` for `>100%` (`27` breached slots), `#FEF3C7` for `80%–100%` (`50` near-limit slots), `#DCFCE7` for `<80%` (`19` healthy slots).
- **Bar Chart:** Top 5 single-month overruns (`2025-10 Retail & Apparel +₹12,476`, `2025-12 Travel & Leisure +₹6,349`, `2026-03 Retail & Apparel +₹4,759`).

### Page 3 — Data Quality & Edge-Case Audit Console
- **KPI Audit Badges:** `Reconciliation Check = PASS (₹0.00)`, `Uncategorised Rows Audited = 23`, `Refund Credits = 16`, `Month-End Boundary Rows = 24`.
- **Interactive Audit Table:** Filters `is_refund = TRUE`, `was_uncategorised = TRUE`, or `is_month_end = TRUE` showing `transaction_id`, `raw_date`, `date`, `raw_category`, `category`, `resolution_status`, and `amount`.

---

## 4. Step-by-Step Build Guide in Power BI Desktop
1. Open Power BI Desktop → **Get Data → Text/CSV** → Load `python_project/cleaned_expenses.csv` and `python_project/reconciliation_summary.csv`.
2. In **Power Query Editor**, verify column types: `date` = Date, `amount` = Decimal Number, `is_refund` / `was_uncategorised` / `is_month_end` = True/False.
3. Click **Enter Data** to create `RBT_Dim_Budget` with the 8 category ceilings (`Home & Rent` ₹30,000 through `Travel & Leisure` ₹11,000) plus `Uncategorised` ₹0.
4. Paste the DAX measures from Section 2 into a `_Measures` table, apply custom INR format string `"₹"#,##0;-"₹"#,##0;"₹"0`, and save as **`powerbi/Ruppes_Budget_Tracker_Dashboard.pbix`**.
