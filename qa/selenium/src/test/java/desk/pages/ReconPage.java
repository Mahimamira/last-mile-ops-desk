package desk.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;
import java.util.List;

/** COD reconciliation ("/reconciliation"): match a courier remittance file against our COD orders. */
public class ReconPage extends BasePage {

    public static final List<String> SUMMARY_CARDS = List.of("recon-expected", "recon-remitted", "recon-gap", "recon-issues");
    /** Column positions in the lines table. */
    public static final int COL_ORDER = 1, COL_STATUS = 6, COL_TICKET = 7;

    public ReconPage(WebDriver driver) {
        super(driver);
    }

    public ReconPage open() {
        open("/reconciliation");
        visible(testId("recon-runs"));
        return this;
    }

    public String useTodaysSample() {
        click(testId("recon-use-sample"));
        return text(testId("recon-file-name"));
    }

    /** Clicks "Match against our orders"; the app then opens the new run. Returns the new run id from the URL. */
    public String matchAgainstOrders() {
        String before = driver.getCurrentUrl();
        click(testId("run-recon"));
        waitForToast("lines matched");
        new WebDriverWait(driver, Duration.ofSeconds(20))
                .until(d -> !d.getCurrentUrl().equals(before) && d.getCurrentUrl().contains("run="));
        String runId = driver.getCurrentUrl().replaceAll(".*run=([^&]+).*", "$1");
        wait.until(d -> isPresent(By.xpath("//*[@data-slot='card-title'][contains(., 'Line by line: " + runId + "')]")));
        return runId;
    }

    public String summaryValue(String cardTestId) {
        return text(By.cssSelector("[data-testid='" + cardTestId + "'] [data-slot='card-title']"));
    }

    public int summaryCardCount() {
        return all(By.cssSelector("[data-testid='recon-summary'] [data-slot='card']")).size();
    }

    public DataTable lines() {
        return new DataTable(driver, "recon-lines");
    }

    public List<String> runIds() {
        return all(By.cssSelector("[data-testid='recon-runs'] tbody tr td:first-child"))
                .stream().map(td -> td.getText().trim()).toList();
    }

    /** Clicks the first ticket link in the problem lines and returns the ticket id. */
    public String openFirstLineTicket() {
        By link = By.cssSelector("[data-testid='recon-lines'] tbody a[href*='/queue?ticket=']");
        String id = text(link);
        click(link);
        return id;
    }
}
