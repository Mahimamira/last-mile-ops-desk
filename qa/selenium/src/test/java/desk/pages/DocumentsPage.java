package desk.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;
import java.util.List;

/** Invoice check ("/documents"): list of seller invoices and a sheet that runs OCR and compares fields. */
public class DocumentsPage extends BasePage {

    private static final By SHEET_STATUS = By.cssSelector("[data-testid='document-sheet'] [data-slot='sheet-header'] [data-testid='status-badge']");
    private static final By OCR_ROWS = By.cssSelector("[data-testid='ocr-checks'] tbody tr");

    public DocumentsPage(WebDriver driver) {
        super(driver);
    }

    public DocumentsPage open() {
        open("/documents");
        table().waitUntilShown();
        return this;
    }

    public DataTable table() {
        return new DataTable(driver, "documents-table");
    }

    /** Opens the document and waits until its invoice image is shown. */
    public DocumentsPage openDocument(String docId) {
        click(testId("doc-row-" + docId));
        visible(testId("document-sheet"));
        visible(testId("invoice-image"));
        return this;
    }

    public String sheetStatus() {
        return text(SHEET_STATUS);
    }

    /** Clicks "Run OCR check" and waits (OCR is slow, up to 60 s) for the field comparison table. */
    public DocumentsPage runOcr() {
        click(testId("run-ocr"));
        new WebDriverWait(driver, Duration.ofSeconds(60))
                .until(ExpectedConditions.visibilityOfElementLocated(testId("ocr-checks")));
        return this;
    }

    /** Each row: [field, order says, invoice says, match yes/no]. */
    public List<List<String>> ocrChecks() {
        return all(OCR_ROWS).stream().map(DataTable::cells).toList();
    }

    public boolean allFieldsMatch() {
        return ocrChecks().stream().allMatch(row -> row.get(3).contains("yes"));
    }

    /** Width of the open document sheet in CSS pixels. */
    public long sheetWidth() {
        return ((Number) ((org.openqa.selenium.JavascriptExecutor) driver).executeScript(
                "return document.querySelector('[data-testid=document-sheet]').getBoundingClientRect().width")).longValue();
    }

    /** True when the "Order vs what the invoice says" table is wider than the sheet and gets cut off (QA-BUG-17). */
    public boolean checksTableIsCutOff() {
        return Boolean.TRUE.equals(((org.openqa.selenium.JavascriptExecutor) driver).executeScript(
                "const t = document.querySelector('[data-testid=ocr-checks]'); const box = t.closest('[data-slot=table-container]') || t.parentElement;"
                        + "return box.scrollWidth > box.clientWidth + 1"));
    }

    /** Waits until the invoice image has finished loading and returns its width in pixels. */
    public long invoiceImageWidth() {
        WebElement image = visible(testId("invoice-image"));
        wait.until(d -> Boolean.TRUE.equals(((org.openqa.selenium.JavascriptExecutor) d)
                .executeScript("return arguments[0].complete && arguments[0].naturalWidth > 0", image)));
        return Long.parseLong(image.getDomProperty("naturalWidth"));
    }
}
