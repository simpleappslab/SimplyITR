# Generates a synthetic Form 16 (fictional data) laid out like a TRACES Form 16.
import sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
out = sys.argv[1]
c = canvas.Canvas(out, pagesize=A4)
W, H = A4
y = H - 40
def row(label, amt=None, x2=520, size=8):
    global y
    c.setFont("Helvetica", size)
    c.drawString(30, y, label)
    if amt is not None:
        c.drawRightString(x2, y, amt)
    y -= 14
def newpage():
    global y
    c.showPage(); y = H - 40
row("FORM NO. 16", size=11)
row("PART A")
row("Certificate under Section 203 of the Income-tax Act, 1961 for tax deducted at source on salary")
row("Name and address of the Employer   Name and address of the Employee")
row("ACME SOFTWARE PRIVATE LIMITED     RAVI KUMAR")
row("PAN of the Deductor  AAACA1234B    TAN of the Deductor  BLRA12345C    PAN of the Employee  ABCPK1234F")
row("Assessment Year  2026-27     Period with the Employer  From 01-Apr-2025  To 31-Mar-2026")
row("Quarter  Receipt Numbers  Amount paid/credited  Amount of tax deducted  Amount of tax deposited")
row("Q1  QQWERTYU  450000.00  27000.00  27000.00")
row("Q2  QQWERTYI  450000.00  27000.00  27000.00")
row("Q3  QQWERTYO  450000.00  27000.00  27000.00")
row("Q4  QQWERTYP  450000.00  27000.00  27000.00")
row("Total (Rs.)  1800000.00  108000.00  108000.00")
newpage()
row("PART B (Annexure)")
row("Details of Salary Paid and any other income and tax deducted")
row("Whether opting out of taxation u/s 115BAC(1A)?   No")
row("1. Gross Salary")
row("(a) Salary as per provisions contained in section 17(1)", "1750000.00")
row("(b) Value of perquisites under section 17(2) (as per Form No. 12BA, wherever applicable)", "50000.00")
row("(c) Profits in lieu of salary under section 17(3) (as per Form No. 12BA, wherever applicable)", "0.00")
row("(d) Total", "1800000.00")
row("2. Less: Allowances to the extent exempt under section 10")
row("(a) Travel concession or assistance under section 10(5)", "0.00")
row("(e) House rent allowance under section 10(13A)", "0.00")
row("(h) Total amount of exemption claimed under section 10", "0.00")
row("4. Less: Deductions under section 16")
row("(a) Standard deduction under section 16(ia)", "75000.00")
row("(c) Tax on employment under section 16(iii)", "0.00")
row("6. Income chargeable under the head \"Salaries\" [(3+1(e)-5]", "1725000.00")
row("9. Gross total income (6+8)", "1725000.00")
row("10. Deductions under Chapter VI-A   Gross Amount   Deductible Amount")
row("(a) Deduction in respect of life insurance premia, contributions to provident fund etc. under section 80C", "86400.00     0.00")
row("(d) Deduction in respect of contribution by Employer to pension scheme under section 80CCD (2)", "70000.00     70000.00")
row("(e) Deduction in respect of health insurance premia under section 80D", "0.00    0.00")
row("11. Aggregate of deductible amount under Chapter VI-A", "70000.00")
row("12. Total taxable income (9-11)", "1655000.00")
row("13. Tax on total income", "131000.00")
row("14. Rebate under section 87A, if applicable", "0.00")
row("15. Surcharge, wherever applicable", "0.00")
row("16. Health and education cess", "5240.00")
row("17. Tax payable (13+15+16-14)", "136240.00")
row("18. Less: Relief under section 89 (attach details)", "0.00")
row("19. Net tax payable (17-18)", "136240.00")
c.save()
