-- =============================================================================
-- Ruppes_Budget_Tracker — Oracle PL/SQL Budget Enforcement & Audit Logic
-- =============================================================================
-- Objects Created:
--   1. fn_rbt_category_net_spend : Computes net INR spend (Gross - Refunds)
--   2. sp_rbt_audit_monthly_budget: Audits all 8 budgeted categories for a month
--                                   and writes governance alerts to RBT_BUDGET_ALERTS
--   3. trg_rbt_expenses_bi       : BEFORE INSERT/UPDATE trigger enforcing refund sign,
--                                  month-end calendar flags, and category defaults
-- =============================================================================

CREATE OR REPLACE FUNCTION fn_rbt_category_net_spend (
    p_billing_month IN VARCHAR2,
    p_category_id   IN NUMBER
) RETURN NUMBER IS
    v_net_spend NUMBER(12, 2);
BEGIN
    SELECT NVL(SUM(AMOUNT_INR), 0)
      INTO v_net_spend
      FROM RBT_FACT_EXPENSES
     WHERE BILLING_MONTH = p_billing_month
       AND CATEGORY_ID   = p_category_id;

    RETURN ROUND(v_net_spend, 2);
END fn_rbt_category_net_spend;
/

CREATE OR REPLACE PROCEDURE sp_rbt_audit_monthly_budget (
    p_billing_month IN VARCHAR2
) IS
    v_net_spend  NUMBER(12, 2);
    v_util_pct   NUMBER(7, 2);
    v_severity   VARCHAR2(20);
    v_message    VARCHAR2(300);
    v_breach_cnt NUMBER := 0;
BEGIN
    DELETE FROM RBT_BUDGET_ALERTS
     WHERE BILLING_MONTH = p_billing_month;

    FOR rec IN (
        SELECT b.CATEGORY_ID,
               c.CATEGORY_NAME,
               b.BUDGET_CEILING_INR,
               b.ALERT_THRESHOLD_PCT
          FROM RBT_FACT_BUDGET b
          JOIN RBT_DIM_CATEGORY c ON c.CATEGORY_ID = b.CATEGORY_ID
         WHERE b.BILLING_MONTH = p_billing_month
           AND b.BUDGET_CEILING_INR > 0
         ORDER BY c.CATEGORY_ID
    ) LOOP
        v_net_spend := fn_rbt_category_net_spend(p_billing_month, rec.CATEGORY_ID);
        v_util_pct  := ROUND((v_net_spend / rec.BUDGET_CEILING_INR) * 100, 2);

        IF v_util_pct > 100 THEN
            v_severity := 'BREACHED';
            v_breach_cnt := v_breach_cnt + 1;
            v_message := rec.CATEGORY_NAME || ' exceeded monthly ceiling by INR '
                         || TO_CHAR(v_net_spend - rec.BUDGET_CEILING_INR, 'FM99,99,990.00')
                         || ' (' || TO_CHAR(v_util_pct, 'FM990.00') || '% utilized).';
        ELSIF v_util_pct >= rec.ALERT_THRESHOLD_PCT THEN
            v_severity := 'NEAR_LIMIT';
            v_message := rec.CATEGORY_NAME || ' reached ' || TO_CHAR(v_util_pct, 'FM990.00')
                         || '% of INR ' || TO_CHAR(rec.BUDGET_CEILING_INR, 'FM99,99,990.00') || ' limit.';
        ELSE
            v_severity := 'WITHIN_BUDGET';
            v_message := rec.CATEGORY_NAME || ' is healthy at ' || TO_CHAR(v_util_pct, 'FM990.00') || '% utilization.';
        END IF;

        INSERT INTO RBT_BUDGET_ALERTS (
            BILLING_MONTH, CATEGORY_ID, NET_SPEND_INR, BUDGET_CEILING_INR,
            UTILIZATION_PCT, ALERT_SEVERITY, ALERT_MESSAGE
        ) VALUES (
            p_billing_month, rec.CATEGORY_ID, v_net_spend, rec.BUDGET_CEILING_INR,
            v_util_pct, v_severity, v_message
        );
    END LOOP;

    COMMIT;
    DBMS_OUTPUT.PUT_LINE(
        'Ruppes_Budget_Tracker Audit [' || p_billing_month || ']: Completed with '
        || v_breach_cnt || ' BREACHED categories logged.'
    );
END sp_rbt_audit_monthly_budget;
/

CREATE OR REPLACE TRIGGER trg_rbt_expenses_bi
BEFORE INSERT OR UPDATE ON RBT_FACT_EXPENSES
FOR EACH ROW
DECLARE
    v_bmonth       VARCHAR2(7);
    v_is_month_end CHAR(1);
    v_uncat_id     NUMBER;
BEGIN
    -- 1. Synchronise billing_month and month-end flag from conformed RBT_DIM_DATE
    SELECT BILLING_MONTH, IS_MONTH_END
      INTO v_bmonth, v_is_month_end
      FROM RBT_DIM_DATE
     WHERE DATE_KEY = :NEW.DATE_KEY;

    :NEW.BILLING_MONTH := v_bmonth;
    :NEW.IS_MONTH_END  := v_is_month_end;

    -- 2. Enforce exact refund sign & transaction type invariant
    IF :NEW.AMOUNT_INR < 0 THEN
        :NEW.IS_REFUND := 'Y';
        :NEW.TXN_TYPE  := 'REFUND';
    ELSE
        :NEW.IS_REFUND := 'N';
        :NEW.TXN_TYPE  := 'EXPENSE';
    END IF;

    -- 3. Default null category_id safely to canonical 'Uncategorised'
    IF :NEW.CATEGORY_ID IS NULL THEN
        SELECT CATEGORY_ID INTO v_uncat_id
          FROM RBT_DIM_CATEGORY
         WHERE CATEGORY_NAME = 'Uncategorised';
        :NEW.CATEGORY_ID       := v_uncat_id;
        :NEW.WAS_UNCATEGORISED := 'Y';
        :NEW.RESOLUTION_STATUS := 'STANDARDIZED_UNCATEGORISED';
    END IF;
END trg_rbt_expenses_bi;
/

-- Execute monthly governance audit across all 12 cycles (2025-07 to 2026-06)
SET SERVEROUTPUT ON;
BEGIN
    FOR m IN (SELECT DISTINCT BILLING_MONTH FROM RBT_FACT_BUDGET ORDER BY BILLING_MONTH) LOOP
        sp_rbt_audit_monthly_budget(m.BILLING_MONTH);
    END LOOP;
END;
/
