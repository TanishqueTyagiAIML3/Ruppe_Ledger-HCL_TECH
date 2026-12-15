# Ruppes_Budget_Tracker — 90–120s Demo Video Walkthrough Script

- **Project:** Ruppes_Budget_Tracker (Project No. 9 — Personal Expense Tracker & Budget Dashboard, INR ₹)
- **Author:** Tanishque Tyagi (`tanishque30@gmail.com`)
- **Demo Video Folder:** [https://drive.google.com/drive/folders/18h9K4NZq2bP-kmEsjtjXF9OExF8NKDo4?usp=sharing](https://drive.google.com/drive/folders/18h9K4NZq2bP-kmEsjtjXF9OExF8NKDo4?usp=sharing)
- **GitHub Repository:** [https://github.com/TanishqueTyagiAIML3/Ruppe_Ledger-HCL_TECH.git](https://github.com/TanishqueTyagiAIML3/Ruppe_Ledger-HCL_TECH.git)

---

| Time | Visual on Screen | Voiceover Script |
| :--- | :--- | :--- |
| **0:00–0:15** | Launch Portal & Overview Dashboard (`Ruppes_Budget_Tracker`) | "Welcome to **Ruppes_Budget_Tracker**, my Project No. 9 Banking & Finance solution for personal INR expense tracking and budget governance across 12 monthly cycles from July 2025 to June 2026." |
| **0:15–0:35** | Executive KPI strip & Monthly Spend Trend chart (`₹11,22,838` gross, `₹26,663` refunds, `₹10,96,175` net vs `₹11,40,000` ceiling) | "Across 240 reconciled transactions, gross spending of ₹11.23 lakh minus ₹26,663 in merchant refunds yields ₹10.96 lakh net spend—96.2% of the ₹95,000 monthly ceiling. Three seasonal months—October Diwali, December holidays, and March FY-end—crossed budget, while our OLS regression card forecasts ₹92,781 next month." |
| **0:35–0:60** | Ledger & Data Quality Audit view + Terminal running `expense_pipeline.py` and `reconcile_check.py` | "In the ETL audit tab and Python terminal, we verify all four edge cases: 6 exact duplicate webhook postings totaling ₹18,662 are eliminated, 23 dirty categories are cleanly resolved with 3 opaque peer transfers isolated in `Uncategorised`, 16 negative refund credits net accurately, and all 12 calendar month-ends—including February 28th at 23:59:59—reconcile with exact ₹0.00 variance." |
| **0:60–0:85** | Oracle SQL Star-Schema (`01_ddl_schema.sql` through `05_sample_reconciliation_and_breach_verify.sql`) & ER Diagram | "The exact same 240 rows power our Oracle Star Schema (`RBT_FACT_EXPENSES`, `RBT_FACT_BUDGET`, and conformed dimensions). Our PL/SQL procedure `sp_rbt_audit_monthly_budget` evaluates all 96 category-months—logging 27 breaches, 50 near-limit alerts, and 19 within-budget slots—while our `BEFORE INSERT` trigger guarantees refund signs and wall-clock billing months." |
| **0:85–1:45** | Live Add Expense Modal, AI Analyst / Advisor tab & LMS Submission Artifacts | "Finally, users can log new INR expenses or refund credits live, inspect Power BI DAX specifications, or download the complete LMS deliverable bundle in CSV, Excel, PDF, and Word formats. Thank you for watching!" |
