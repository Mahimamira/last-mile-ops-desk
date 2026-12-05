package desk.proof;

import desk.base.BaseTest;
import desk.pages.DataTable;
import desk.pages.DocumentsPage;
import desk.pages.OrdersPage;
import desk.pages.OverviewPage;
import desk.pages.QueuePage;
import desk.pages.QueuePage.TicketRow;
import desk.pages.ReconPage;
import desk.pages.ReportsPage;
import desk.pages.RoleSwitcher;
import desk.pages.TicketSheet;
import desk.pages.UploadPage;
import org.openqa.selenium.By;
import org.openqa.selenium.Dimension;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.Keys;
import org.openqa.selenium.OutputType;
import org.openqa.selenium.TakesScreenshot;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.interactions.Actions;
import org.testng.annotations.AfterClass;
import org.testng.annotations.BeforeClass;
import org.testng.annotations.Test;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.Base64;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Not a test: a scripted tour of the app that saves named screenshots to proof/screenshots/ for the
 * case study. It walks the real flows (maker-checker, seller file, OCR, COD reconciliation) on a fresh
 * database, so every picture shows something the app actually did.
 *
 * Besides full-page pictures it saves "widget" pictures (w-*.png): one card or one side sheet, cut out of the
 * page with Chrome's own screenshot command, so the case study can show exactly the part it talks about.
 *
 * Run it on its own (it is not in testng.xml):  mvn test -Dsuite=proof.xml -DbaseUrl=http://localhost:3222
 */
public class ProofTour {

    private static final Path OUT = Paths.get(System.getProperty("user.dir"), "..", "..", "proof", "screenshots").normalize();
    private static final String NOTE = "Called the courier hub; delivery confirmed for tomorrow and customer informed by phone.";
    private WebDriver driver;
    private boolean keepScroll;
    private final HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).build();

    @BeforeClass
    public void start() throws Exception {
        HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(BaseTest.BASE_URL + "/api/system/reset"))
                .POST(HttpRequest.BodyPublishers.noBody()).build(), HttpResponse.BodyHandlers.ofString());
        if (r.statusCode() != 200) throw new IllegalStateException("reset failed: " + r.statusCode());
        Files.createDirectories(OUT);
        ChromeOptions options = new ChromeOptions();
        options.addArguments("--headless=new", "--window-size=1440,900", "--disable-gpu", "--hide-scrollbars",
                "--force-device-scale-factor=1", "--lang=en-IN");
        driver = new ChromeDriver(options);
        driver.manage().timeouts().pageLoadTimeout(Duration.ofSeconds(45));
    }

    @AfterClass(alwaysRun = true)
    public void stop() {
        if (driver != null) driver.quit();
    }

    @Test
    public void tour() throws Exception {
        // 1. Overview
        new OverviewPage(driver).open();
        settle();
        shot("01-overview", true);
        widget("w-overview-kpis", "tid('kpi-on-time').parentElement");
        widget("w-overview-flow", "card('Orders in, deliveries out')");
        widget("w-overview-attention", "card('Needs attention now')");
        widget("w-overview-courier-scorecard", "card('Courier scorecard')");
        widget("w-overview-team", "card('Team, last 7 days')");

        // 2. Work queue and one ticket with its history
        QueuePage queue = new QueuePage(driver).open();
        settle();
        shot("02-work-queue", false);
        widget("w-queue", "tid('tab-open').closest('div.flex.flex-col.gap-4')");
        queue.selectTab("overdue");
        queue.openFirstRow();
        settle();
        shot("03-ticket-sheet-overdue", false);
        widget("w-ticket-overdue", "tid('ticket-sheet')");
        escape();

        // 3. Maker-checker: the agent resolves a Rs 10,000+ ticket, the checker approves it
        queue = new QueuePage(driver).open();
        // An SLA ticket, so the note above (a courier follow-up) fits the problem.
        TicketRow big = queue.findTicket("open", t -> t.value() >= 10_001 && t.kind().startsWith("Delivery promise")
                        && Set.of("Open", "Escalated", "In progress").contains(t.status()))
                .orElseThrow(() -> new IllegalStateException("no high-value ticket to resolve"));
        queue.selectTab("open");
        TicketSheet sheet = queue.openTicket(big.id()).prepareForResolve(RoleSwitcher.AGENT);
        sheet.resolve(NOTE);
        sheet.waitForStatus("Pending approval");
        settle();
        shot("04-maker-pending-approval-agent-view", false, true);
        widget("w-maker-pending-approval", "tid('ticket-sheet')");
        escape();
        new RoleSwitcher(driver).switchToChecker();
        queue = new QueuePage(driver).open();
        queue.selectTab("approval");
        settle();
        shot("05-checker-approval-tab", false);
        widget("w-checker-approval-tab", "tid('tab-open').closest('div.flex.flex-col.gap-4')");
        sheet = queue.openTicket(big.id());
        settle();
        shot("06-checker-before-approve", false);
        sheet.approve();
        settle();
        shot("07-checker-approved", false, true);
        // Same sheet scrolled to the end: resolution, "Approved by" and the full history.
        ((JavascriptExecutor) driver).executeScript(
                "document.querySelectorAll('[role=dialog], [role=dialog] *').forEach(e => { e.scrollTop = e.scrollHeight })");
        Thread.sleep(400);
        keepScroll = true;
        shot("07b-checker-approved-history", false, true);
        keepScroll = false;
        widget("w-checker-approved", "tid('ticket-sheet')");
        escape();

        // 3b. The team lead resolves a big ticket herself: no Approve button on her own work (QA-BUG-14)
        queue = new QueuePage(driver).open();
        TicketRow own = queue.findTicket("open", t -> t.value() >= 10_001 && !t.id().equals(big.id())
                        && t.kind().startsWith("Delivery promise")
                        && Set.of("Open", "Escalated", "In progress").contains(t.status()))
                .orElseThrow(() -> new IllegalStateException("no second high-value ticket"));
        queue.selectTab("open");
        sheet = queue.openTicket(own.id()).prepareForResolve(RoleSwitcher.CHECKER);
        sheet.resolve(NOTE);
        sheet.waitForStatus("Pending approval");
        waitFor(By.cssSelector("[data-testid='own-approval-note']"));
        settle();
        widget("w-checker-own-resolution", "tid('ticket-sheet')");
        escape();
        new RoleSwitcher(driver).switchToAgent();

        // 4. The order behind that ticket: tickets, invoice check and COD money in one sheet
        String orderId = orderOf(big.id());
        driver.get(BaseTest.BASE_URL + "/orders?order=" + orderId);
        new OrdersPage(driver).table().waitUntilShown();
        waitFor(By.cssSelector("[data-testid='order-sheet'] table, [data-testid='order-sheet'] p"));
        settle();
        shot("08-order-sheet", false);
        widget("w-order-sheet", "tid('order-sheet')");
        escape();
        new OrdersPage(driver).open().toggleLateOnly();
        settle();
        shot("09-orders-late-only", false);

        // 5. Seller file: check (nothing saved), then save
        UploadPage upload = new UploadPage(driver).open();
        upload.useTodaysSample();
        upload.checkFile();
        settle();
        shot("10-seller-file-checked", true);
        widget("w-upload-pick-file", "card('1. Pick the file')");
        widget("w-upload-report", "tid('batch-report')");
        widget("w-upload-why-held", "card('Why rows were held')");
        widget("w-upload-rows", "card('Row by row')");
        widget("w-upload-rules", "card('The 12 rules')");
        upload.save();
        settle();
        shot("11-seller-file-saved", true);
        queue = new QueuePage(driver).open();
        queue.filterByKind("Bad row in seller file");
        settle();
        shot("12-queue-bad-row-tickets", false);
        widget("w-queue-bad-rows", "tid('tab-open').closest('div.flex.flex-col.gap-4')");

        // 6. Invoice OCR: one that matches and one that does not
        boolean verified = false, mismatch = false;
        for (int i = 0; i < 10 && !(verified && mismatch); i++) {
            DocumentsPage docs = new DocumentsPage(driver).open();
            DataTable table = docs.table();
            table.search("Pending");
            var rows = driver.findElements(By.cssSelector("[data-testid^='doc-row-']"));
            if (rows.isEmpty()) break;
            String docId = rows.get(0).getDomAttribute("data-testid").replace("doc-row-", "");
            docs.openDocument(docId);
            docs.invoiceImageWidth();
            docs.runOcr();
            settle();
            if (docs.allFieldsMatch() && !verified) {
                shot("13-ocr-verified", false, true);
                widget("w-ocr-verified", "tid('document-sheet')");
                widget("w-ocr-compare-verified", "tid('ocr-checks').closest('section')");
                verified = true;
            }
            if (!docs.allFieldsMatch() && !mismatch) {
                shot("14-ocr-mismatch", false, true);
                widget("w-ocr-mismatch", "tid('document-sheet')");
                widget("w-ocr-compare-mismatch", "tid('ocr-checks').closest('section')");
                widget("w-ocr-invoice-mismatch", "tid('invoice-image')");
                mismatch = true;
            }
            escape();
        }
        new DocumentsPage(driver).open();
        settle();
        shot("15-documents-list", false);

        // 7. COD reconciliation
        ReconPage recon = new ReconPage(driver).open();
        recon.useTodaysSample();
        recon.matchAgainstOrders();
        settle();
        shot("16-cod-reconciliation", true);
        widget("w-recon-summary", "tid('recon-summary')");
        widget("w-recon-lines", "card('Line by line')");

        // 8. Insights and reports
        driver.get(BaseTest.BASE_URL + "/insights");
        waitFor(By.cssSelector("[data-testid='findings']"));
        settle();
        shot("17-insights-2025", true);
        widget("w-insights-findings", "tid('findings')");
        widget("w-insights-monthly", "card('Late deliveries and returns by month')");
        widget("w-insights-couriers", "card('Late deliveries by courier')");
        widget("w-insights-regions", "card('Late deliveries by region')");
        new ReportsPage(driver).open();
        settle();
        shot("18-reports-and-audit", true);
        widget("w-reports-downloads", "card('Open tickets').parentElement");
        widget("w-reports-audit", "[...document.querySelectorAll('[data-slot=card]')].find(c => c.textContent.includes('Latest 300 actions'))");

        // 9. Back on the overview after the work above
        new OverviewPage(driver).open();
        settle();
        shot("19-overview-after-the-shift", false);
    }

    // ------------------------------------------------------------------ helpers

    private static final String FIND = "const card = t => [...document.querySelectorAll('[data-slot=card]')]"
            + ".find(c => (c.querySelector('[data-slot=card-title]')?.textContent || '').trim().startsWith(t));"
            + "const tid = t => document.querySelector(`[data-testid=\"${t}\"]`);";

    /**
     * Saves one part of the page (a card, a group of cards or a side sheet) as proof/screenshots/{name}.png.
     * The window is made tall enough to show the whole part, then Chrome's DevTools screenshot command
     * cuts out just that rectangle at 2x, so there is no sidebar and no inner scroll bar in the picture.
     */
    private void widget(String name, String find) throws Exception {
        JavascriptExecutor js = (JavascriptExecutor) driver;
        js.executeScript("if(!document.getElementById('proof-hide-toasts')){const s=document.createElement('style');"
                + "s.id='proof-hide-toasts';s.textContent='[data-sonner-toaster]{display:none!important}';"
                + "document.head.appendChild(s)}");
        String el = FIND + "const el = (" + find + "); if (!el) throw new Error('widget not found: " + name + "');";
        // A sheet scrolls inside itself, so it needs the height of its content; anything else needs the page height.
        Number need = (Number) js.executeScript(el
                + "const d = el.closest('[role=dialog]');"
                + "if (d) { d.scrollTop = 0; return [...d.children].reduce((m, c) => m + c.getBoundingClientRect().height, 0) + 16 }"
                + "return Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)");
        int target = Math.min(4000, Math.max(900, need.intValue()));
        Number frame = (Number) js.executeScript("return window.outerHeight - window.innerHeight");
        driver.manage().window().setSize(new Dimension(1440, target + Math.max(0, frame.intValue())));
        // Charts redraw (and animate) after a resize; wait for that to finish.
        Thread.sleep(1800);
        @SuppressWarnings("unchecked")
        Map<String, Object> r = (Map<String, Object>) js.executeScript(el
                + "window.scrollTo(0, 0);"
                + "const d = el.closest('[role=dialog]'); const b = el.getBoundingClientRect();"
                + "if (d === el) { const bottom = Math.max(...[...el.querySelectorAll('*')].map(c => c.getBoundingClientRect().bottom));"
                + "  return {x: b.left, y: b.top, w: b.width, h: Math.min(b.height, bottom - b.top + 24)} }"
                + "const pad = 12;"
                + "return {x: Math.max(0, b.left - pad), y: Math.max(0, b.top + window.scrollY - pad), w: b.width + 2 * pad, h: b.height + 2 * pad}");
        Map<String, Object> clip = Map.of(
                "x", ((Number) r.get("x")).doubleValue(), "y", ((Number) r.get("y")).doubleValue(),
                "width", ((Number) r.get("w")).doubleValue(), "height", ((Number) r.get("h")).doubleValue(), "scale", 2);
        // Capturing beyond the viewport resizes the page for a moment, which makes the charts redraw from zero.
        // Only do it when the widget does not fit in the window.
        Number inner = (Number) js.executeScript("return window.innerHeight");
        boolean beyond = ((Number) r.get("y")).doubleValue() + ((Number) r.get("h")).doubleValue() > inner.doubleValue();
        Map<String, Object> res = ((ChromeDriver) driver).executeCdpCommand("Page.captureScreenshot",
                Map.of("format", "png", "clip", clip, "captureBeyondViewport", beyond));
        Files.write(OUT.resolve(name + ".png"), Base64.getDecoder().decode((String) res.get("data")));
        System.out.println("proof: " + name + ".png");
        js.executeScript("document.getElementById('proof-hide-toasts')?.remove()");
        driver.manage().window().setSize(new Dimension(1440, 900));
        Thread.sleep(400);
    }

    private String orderOf(String ticketId) throws Exception {
        String body = http.send(HttpRequest.newBuilder(URI.create(BaseTest.BASE_URL + "/api/tickets/" + ticketId)).build(),
                HttpResponse.BodyHandlers.ofString()).body();
        Matcher m = Pattern.compile("\"order_id\":\"(ORD-[0-9]+)\"").matcher(body);
        if (!m.find()) throw new IllegalStateException("ticket " + ticketId + " has no order");
        return m.group(1);
    }

    private void waitFor(By locator) {
        new org.openqa.selenium.support.ui.WebDriverWait(driver, Duration.ofSeconds(20))
                .until(org.openqa.selenium.support.ui.ExpectedConditions.visibilityOfElementLocated(locator));
    }

    /** Lets toasts, charts and sheet animations finish so the picture is stable. */
    private void settle() throws InterruptedException {
        Thread.sleep(900);
    }

    private void escape() throws InterruptedException {
        new Actions(driver).sendKeys(Keys.ESCAPE).perform();
        Thread.sleep(500);
    }

    /** Full-height pictures grow the window to the page height (max 4000 px), then shrink it back. */
    private void shot(String name, boolean fullPage) throws Exception {
        shot(name, fullPage, false);
    }

    /**
     * hideToasts: a toast sits over the top-right corner, which is where a side sheet's title is.
     * For sheet pictures the toast is hidden (the sheet itself shows the new state).
     */
    private void shot(String name, boolean fullPage, boolean hideToasts) throws Exception {
        JavascriptExecutor js = (JavascriptExecutor) driver;
        // A side sheet keeps its scroll position after a button click; show its header (ID, status) instead.
        if (!keepScroll) js.executeScript("document.querySelectorAll('[role=dialog], [role=dialog] *').forEach(e => { if (e.scrollTop > 0) e.scrollTop = 0 })");
        if (hideToasts) {
            js.executeScript("const s=document.createElement('style');s.id='proof-hide-toasts';"
                    + "s.textContent='[data-sonner-toaster]{display:none!important}';document.head.appendChild(s);");
        }
        if (fullPage) {
            // The window size includes a little browser frame, and the layout can grow once the window is
            // taller, so measure and resize until the viewport holds the whole page.
            for (int i = 0; i < 4; i++) {
                Number h = (Number) js.executeScript(
                        "return Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)");
                Number inner = (Number) js.executeScript("return window.innerHeight");
                if (inner.intValue() >= Math.min(4000, h.intValue())) break;
                Number frame = (Number) js.executeScript("return window.outerHeight - window.innerHeight");
                int target = Math.min(4000, Math.max(900, h.intValue())) + Math.max(0, frame.intValue());
                driver.manage().window().setSize(new Dimension(1440, target));
                Thread.sleep(700);
            }
        }
        Path png = ((TakesScreenshot) driver).getScreenshotAs(OutputType.FILE).toPath();
        Files.copy(png, OUT.resolve(name + ".png"), StandardCopyOption.REPLACE_EXISTING);
        System.out.println("proof: " + name + ".png");
        if (hideToasts) js.executeScript("document.getElementById('proof-hide-toasts')?.remove()");
        if (fullPage) driver.manage().window().setSize(new Dimension(1440, 900));
    }
}
