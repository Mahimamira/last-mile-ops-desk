package desk.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

import java.time.Duration;
import java.util.List;

import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

/** Seller file upload ("/upload"): load today's sample CSV, check it against the 12 rules, then save it. */
public class UploadPage extends BasePage {

    public UploadPage(WebDriver driver) {
        super(driver);
    }

    public UploadPage open() {
        open("/upload");
        visible(testId("batches-table"));
        return this;
    }

    /** Clicks "Use today's sample" and waits until the file name is shown. Returns that label. */
    public String useTodaysSample() {
        click(testId("batch-use-sample"));
        return text(testId("batch-file-name"));
    }

    /** "2. Check the file (nothing is saved)" - waits for the report cards. */
    public UploadPage checkFile() {
        click(testId("check-file"));
        new WebDriverWait(driver, Duration.ofSeconds(30))
                .until(ExpectedConditions.visibilityOfElementLocated(testId("batch-report")));
        return this;
    }

    /** Number on one report card: "rep-total", "rep-valid", "rep-invalid" or "rep-fixed". */
    public int reportNumber(String cardTestId) {
        return firstNumber(text(By.cssSelector("[data-testid='" + cardTestId + "'] [data-slot='card-title']")));
    }

    /** Rule codes listed in "Why rows were held" (first column). */
    public List<String> heldRuleCodes() {
        visible(testId("by-rule-table"));
        return all(By.cssSelector("[data-testid='by-rule-table'] tbody tr td:first-child"))
                .stream().map(td -> td.getText().trim()).toList();
    }

    public String saveButtonText() {
        return text(testId("commit-file"));
    }

    /** "3. Save" - returns the success alert text. */
    public String save() {
        click(testId("commit-file"));
        return text(testId("commit-result"));
    }

    public List<String> batchIds() {
        return all(By.cssSelector("[data-testid='batches-table'] tbody tr td:first-child"))
                .stream().map(td -> td.getText().trim()).toList();
    }

    public DataTable rowsTable() {
        return new DataTable(driver, "rows-table");
    }
}
