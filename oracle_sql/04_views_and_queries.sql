-- =============================================================================
-- Ruppes_Budget_Tracker — Analytical Views & Verification Queries
-- =============================================================================
-- Views:
--   1. VW_RBT_BUDGET_PERFORMANCE : Monthly category Gross, Refund, Net, Budget & Status
--   2. VW_RBT_EDGE_CASE_AUDIT    : Explicit audit ledger of Refunds, Uncategorised & Month-Ends
-- =============================================================================

CREATE OR REPLACE VIEW VW_RBT_BUDGET_PERFORMANCE AS
SELECT
    b.BILLING_MONTH,
    c.CATEGORY_NAME,
    c.SPEND_GROUP,
    NVL(SUM(CASE WHEN e.AMOUNT_INR > 0 THEN e.AMOUNT_INR ELSE 0 END), 0)       AS GROSS_SPEND_INR,
    NVL(SUM(CASE WHEN e.AMOUNT_INR < 0 THEN ABS(e.AMOUNT_INR) ELSE 0 END), 0)  AS REFUNDS_INR,
    NVL(SUM(e.AMOUNT_INR), 0)                                                  AS NET_SPEND_INR,
    b.BUDGET_CEILING_INR,
    ROUND(NVL(SUM(e.AMOUNT_INR), 0) - b.BUDGET_CEILING_INR, 2)                 AS VARIANCE_INR,
    ROUND((NVL(SUM(e.AMOUNT_INR), 0) / NULLIF(b.BUDGET_CEILING_INR, 0)) * 100, 2) AS UTILIZATION_PCT,
    CASE
        WHEN NVL(SUM(e.AMOUNT_INR), 0) > b.BUDGET_CEILING_INR THEN 'BREACHED'
        WHEN (NVL(SUM(e.AMOUNT_INR), 0) / NULLIF(b.BUDGET_CEILING_INR, 0)) * 100 >= b.ALERT_THRESHOLD_PCT THEN 'NEAR_LIMIT'
        ELSE 'WITHIN_BUDGET'
    END AS BUDGET_STATUS
FROM RBT_FACT_BUDGET b
JOIN RBT_DIM_CATEGORY c
  ON c.CATEGORY_ID = b.CATEGORY_ID
LEFT JOIN RBT_FACT_EXPENSES e
  ON e.BILLING_MONTH = b.BILLING_MONTH
 AND e.CATEGORY_ID   = b.CATEGORY_ID
GROUP BY
    b.BILLING_MONTH,
    c.CATEGORY_NAME,
    c.SPEND_GROUP,
    b.BUDGET_CEILING_INR,
    b.ALERT_THRESHOLD_PCT;

CREATE OR REPLACE VIEW VW_RBT_EDGE_CASE_AUDIT AS
SELECT
    e.TXN_REF_CODE,
    TO_CHAR(d.CALENDAR_DATE, 'YYYY-MM-DD') AS CALENDAR_DATE,
    e.BILLING_MONTH,
    c.CATEGORY_NAME,
    m.MERCHANT_NAME,
    e.DESCRIPTION_TEXT,
    e.AMOUNT_INR,
    e.TXN_TYPE,
    e.IS_REFUND,
    e.WAS_UNCATEGORISED,
    e.RESOLUTION_STATUS,
    e.IS_MONTH_END,
    e.AUDIT_NOTES
FROM RBT_FACT_EXPENSES e
JOIN RBT_DIM_DATE d     ON d.DATE_KEY    = e.DATE_KEY
JOIN RBT_DIM_CATEGORY c ON c.CATEGORY_ID = e.CATEGORY_ID
JOIN RBT_DIM_MERCHANT m ON m.MERCHANT_ID = e.MERCHANT_ID
WHERE e.IS_REFUND = 'Y'
   OR e.WAS_UNCATEGORISED = 'Y'
   OR e.IS_MONTH_END = 'Y';

-- -----------------------------------------------------------------------------
-- Query 1: 12-Month Executive Reconciliation Summary (Gross - Refunds = Net)
-- -----------------------------------------------------------------------------
SELECT
    BILLING_MONTH,
    COUNT(*)                                                                AS TXN_COUNT,
    SUM(CASE WHEN AMOUNT_INR > 0 THEN AMOUNT_INR ELSE 0 END)                AS GROSS_SPEND_INR,
    SUM(CASE WHEN AMOUNT_INR < 0 THEN ABS(AMOUNT_INR) ELSE 0 END)           AS REFUNDS_INR,
    SUM(AMOUNT_INR)                                                         AS NET_SPEND_INR,
    95000                                                                   AS MONTHLY_BUDGET_INR,
    ROUND((SUM(AMOUNT_INR) / 95000) * 100, 1)                               AS UTILIZATION_PCT,
    CASE
        WHEN SUM(AMOUNT_INR) > 95000 THEN 'BREACHED'
        WHEN SUM(AMOUNT_INR) >= 76000 THEN 'NEAR_LIMIT'
        ELSE 'WITHIN_BUDGET'
    END AS MONTHLY_STATUS
FROM RBT_FACT_EXPENSES
GROUP BY BILLING_MONTH
ORDER BY BILLING_MONTH;

-- -----------------------------------------------------------------------------
-- Query 2: Annual Category Share % & Breach Frequency
-- -----------------------------------------------------------------------------
SELECT
    c.CATEGORY_NAME,
    COUNT(e.EXPENSE_ID)                                                     AS TXN_COUNT,
    SUM(CASE WHEN e.AMOUNT_INR > 0 THEN e.AMOUNT_INR ELSE 0 END)            AS GROSS_INR,
    SUM(CASE WHEN e.AMOUNT_INR < 0 THEN ABS(e.AMOUNT_INR) ELSE 0 END)       AS REFUNDS_INR,
    SUM(e.AMOUNT_INR)                                                       AS NET_INR,
    ROUND(RATIO_TO_REPORT(SUM(e.AMOUNT_INR)) OVER () * 100, 2)              AS SHARE_PCT
FROM RBT_FACT_EXPENSES e
JOIN RBT_DIM_CATEGORY c ON c.CATEGORY_ID = e.CATEGORY_ID
GROUP BY c.CATEGORY_NAME
ORDER BY NET_INR DESC;

-- -----------------------------------------------------------------------------
-- Query 3: Top 10 Single-Month Category Overruns
-- -----------------------------------------------------------------------------
SELECT *
FROM (
    SELECT BILLING_MONTH, CATEGORY_NAME, NET_SPEND_INR, BUDGET_CEILING_INR, VARIANCE_INR, UTILIZATION_PCT
      FROM VW_RBT_BUDGET_PERFORMANCE
     WHERE BUDGET_STATUS = 'BREACHED'
     ORDER BY VARIANCE_INR DESC
)
WHERE ROWNUM <= 10;

-- -----------------------------------------------------------------------------
-- Query 4: Edge-Case Audit Counts (Refunds, Uncategorised, Month-Ends)
-- -----------------------------------------------------------------------------
SELECT
    SUM(CASE WHEN IS_REFUND = 'Y' THEN 1 ELSE 0 END)                                      AS REFUND_COUNT,
    SUM(CASE WHEN IS_REFUND = 'Y' THEN ABS(AMOUNT_INR) ELSE 0 END)                        AS REFUND_TOTAL_INR,
    SUM(CASE WHEN WAS_UNCATEGORISED = 'Y' THEN 1 ELSE 0 END)                              AS DIRTY_CAT_HANDLED,
    SUM(CASE WHEN RESOLUTION_STATUS = 'STANDARDIZED_UNCATEGORISED' THEN 1 ELSE 0 END)     AS CANONICAL_UNCAT_COUNT,
    SUM(CASE WHEN IS_MONTH_END = 'Y' THEN 1 ELSE 0 END)                                   AS MONTH_END_ROW_COUNT,
    COUNT(DISTINCT CASE WHEN IS_MONTH_END = 'Y' THEN BILLING_MONTH END)                   AS MONTH_END_MONTHS_COVERED
FROM RBT_FACT_EXPENSES;

-- -----------------------------------------------------------------------------
-- Query 5: Month-End Boundary Verification (incl. Non-Leap 2026-02-28)
-- -----------------------------------------------------------------------------
SELECT BILLING_MONTH, CALENDAR_DATE, TXN_REF_CODE, CATEGORY_NAME, AMOUNT_INR
FROM VW_RBT_EDGE_CASE_AUDIT
WHERE IS_MONTH_END = 'Y'
ORDER BY CALENDAR_DATE, TXN_REF_CODE;

-- -----------------------------------------------------------------------------
-- Query 6: PL/SQL Alert Tier Distribution Across 96 Budgeted Category-Months
-- -----------------------------------------------------------------------------
SELECT ALERT_SEVERITY, COUNT(*) AS CATEGORY_MONTH_COUNT
FROM RBT_BUDGET_ALERTS
GROUP BY ALERT_SEVERITY
ORDER BY CATEGORY_MONTH_COUNT DESC;
