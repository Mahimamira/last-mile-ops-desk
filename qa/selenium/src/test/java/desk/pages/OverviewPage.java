package desk.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Overview ("/"): 8 KPI cards, the "Needs attention now" table, courier scorecard and team table. */
public class OverviewPage extends BasePage {

    public static final List<String> KPI_IDS = List.of(
            "kpi-on-time", "kpi-sla", "kpi-open", "kpi-tat", "kpi-cod", "kpi-invoice", "kpi-orders", "kpi-approval");

    public OverviewPage(WebDriver driver) {
        super(driver);
    }

    public OverviewPage open() {
        open("/");
        visible(testId("kpi-on-time"));
        return this;
    }

    public int kpiCardCount() {
        return all(By.cssSelector("[data-testid^='kpi-']")).size();
    }

    /** KPI test id -> the big number shown on the card. */
    public Map<String, String> kpiValues() {
        Map<String, String> values = new LinkedHashMap<>();
        for (String id : KPI_IDS) {
            values.put(id, text(By.cssSelector("[data-testid='" + id + "'] [data-slot='card-title']")));
        }
        return values;
    }

    public String kpiLabel(String id) {
        return text(By.cssSelector("[data-testid='" + id + "'] [data-slot='card-description']"));
    }

    /** Body rows of one of the plain tables: "attention-table", "courier-table" or "team-table". */
    public List<WebElement> tableRows(String tableTestId) {
        visible(testId(tableTestId));
        return all(By.cssSelector("[data-testid='" + tableTestId + "'] tbody tr"));
    }

    /** Clicks the first ticket link in "Needs attention now" and returns its ticket id. */
    public String openFirstAttentionTicket() {
        By link = By.cssSelector("[data-testid='attention-table'] tbody tr a[href*='/queue?ticket=']");
        String id = text(link);
        click(link);
        return id;
    }
}
