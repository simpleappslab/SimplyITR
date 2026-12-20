# Generates a synthetic CAMS/KFintech-style CAS (fictional data, password "ABCDE1234F").
import sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.pdfencrypt import StandardEncryption
out = sys.argv[1]
c = canvas.Canvas(out, pagesize=A4, encrypt=StandardEncryption("ABCDE1234F", canPrint=1))
W, H = A4
y = H - 40
def t(x, s, size=7, right=False):
    c.setFont("Helvetica", size)
    (c.drawRightString if right else c.drawString)(x, y, s)
def nl(n=12):
    global y
    y -= n
    if y < 50:
        c.showPage(); y = H - 40
def txn(d, desc, amt, units, nav, bal):
    t(30, d); t(85, desc); t(330, amt, right=True); t(400, units, right=True); t(460, nav, right=True); t(540, bal, right=True); nl()
t(30, "Consolidated Account Statement", 11); nl(16)
t(30, "01-Jan-2017 To 31-Mar-2026"); nl(14)
t(30, "Email Id: test.investor@example.com"); nl()
t(30, "TEST INVESTOR"); nl(18)
t(30, "HDFC Mutual Fund", 9); nl(14)
t(30, "Folio No: 1234567 / 89     PAN: ABCDE1234F     KYC: OK  PAN: OK"); nl()
t(30, "B92Z-HDFC Flexi Cap Fund - Direct Plan - Growth - ISIN: INF179K01UT0(Advisor: DIRECT) Registrar : CAMS"); nl()
t(30, "Opening Unit Balance: 0.000"); nl()
txn("10-Jan-2017", "Purchase", "1,00,000.00".replace(",00,000", "00,000"), "200.000", "500.0000", "200.000")
txn("15-Jun-2024", "Purchase - SIP", "50,000.00", "30.000", "1,666.6667", "230.000")
txn("15-Jun-2024", "*** Stamp Duty ***", "2.50", "", "", "") if False else None
t(30, "15-Jun-2024"); t(85, "*** Stamp Duty ***"); t(330, "2.50", right=True); nl()
txn("10-Jul-2025", "Redemption", "(1,80,000.00)".replace("1,80,000", "180,000"), "(100.000)", "1,800.0000", "130.000")
t(30, "10-Jul-2025"); t(85, "*** STT Paid ***"); t(330, "1.80", right=True); nl()
txn("20-Feb-2026", "Redemption", "(66,000.00)", "(130.000)".replace("130", "120"), "550.0000".replace("550", "550"), "10.000")
t(30, "Closing Unit Balance: 10.000     NAV on 31-Mar-2026: INR 1,900.0000"); nl(18)
t(30, "ICICI Prudential Mutual Fund", 9); nl(14)
t(30, "Folio No: 7654321     PAN: ABCDE1234F     KYC: OK  PAN: OK"); nl()
t(30, "P8019-ICICI Prudential Liquid Fund - Direct Plan - Growth - ISIN: INF109K01VQ1(Advisor: DIRECT) Registrar : CAMS"); nl()
t(30, "Opening Unit Balance: 0.000"); nl()
txn("05-May-2023", "Purchase", "2,00,000.00".replace("2,00,000", "200,000"), "600.000", "333.3333", "600.000")
txn("05-Nov-2025", "Redemption", "(2,30,000.00)".replace("2,30,000", "230,000"), "(600.000)", "383.3333", "0.000")
t(30, "Closing Unit Balance: 0.000     NAV on 31-Mar-2026: INR 390.0000"); nl()
c.save()
