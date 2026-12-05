package desk.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;

import java.util.List;

/** Reports & audit ("/reports"): three CSV downloads and the audit trail table. */
public class ReportsPage extends BasePage {

    private static final By DOWNLOAD_LINKS = By.cssSelector("a[data-testid^='download-']");

    public ReportsPage(WebDriver driver) {
        super(driver);
    }

    public ReportsPage open() {
        open("/reports");
        visible(testId("audit-table"));
        return this;
    }

    public List<WebElement> downloadLinks() {
        return all(DOWNLOAD_LINKS);
    }

    /** Absolute href of each download link. */
    public List<String> downloadUrls() {
        return downloadLinks().stream().map(a -> a.getDomProperty("href")).toList();
    }

    public DataTable auditTable() {
        return new DataTable(driver, "audit-table");
    }
}
