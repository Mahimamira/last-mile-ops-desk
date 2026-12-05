package desk.pages;

import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Predicate;

/** Work queue ("/queue"): tabs with counts, a kind-of-ticket filter, the ticket table and the ticket sheet. */
public class QueuePage extends BasePage {

    /** Tab values used in data-testid="tab-&lt;value&gt;". */
    public static final List<String> TABS = List.of("open", "mine", "unassigned", "overdue", "approval", "resolved");

    /** Column positions in the queue table. */
    public static final int COL_ID = 0, COL_KIND = 2, COL_STATUS = 4, COL_OWNER = 5, COL_DUE = 6, COL_VALUE = 7;

    /** One row of the queue table, as text the user sees. */
    public record TicketRow(String id, String kind, String status, String owner, String due, long value) {
        static TicketRow of(List<String> cells) {
            return new TicketRow(cells.get(COL_ID), cells.get(COL_KIND), cells.get(COL_STATUS), cells.get(COL_OWNER),
                    cells.get(COL_DUE), rupees(cells.get(COL_VALUE)));
        }
    }

    public QueuePage(WebDriver driver) {
        super(driver);
    }

    public QueuePage open() {
        open("/queue");
        table().waitUntilShown();
        waitForHydration(testId("tab-open"));
        return this;
    }

    public DataTable table() {
        return new DataTable(driver, "queue-table");
    }

    public QueuePage selectTab(String tab) {
        click(testId("tab-" + tab));
        wait.until(d -> "active".equals(d.findElement(testId("tab-" + tab)).getDomAttribute("data-state")));
        return this;
    }

    /** The small count shown inside a tab, e.g. "Open 27" -> 27. */
    public int tabCount(String tab) {
        return firstNumber(text(testId("tab-" + tab)));
    }

    public QueuePage filterByKind(String label) {
        chooseOption(testId("type-filter"), label);
        return this;
    }

    /** All rows of the current tab, across every page. */
    public List<TicketRow> allRows() {
        List<TicketRow> rows = new ArrayList<>();
        for (List<String> cells : table().allRows()) rows.add(TicketRow.of(cells));
        return rows;
    }

    /** First ticket in the given tab that matches the condition. */
    public Optional<TicketRow> findTicket(String tab, Predicate<TicketRow> condition) {
        selectTab(tab);
        return allRows().stream().filter(condition).findFirst();
    }

    /** Searches for the ticket id, clicks its row and returns the opened sheet. */
    public TicketSheet openTicket(String ticketId) {
        DataTable table = table();
        table.search(ticketId);
        table.waitForRowCount(1);
        click(testId("ticket-row-" + ticketId));
        return new TicketSheet(driver).waitUntilLoaded(ticketId);
    }

    public TicketSheet openFirstRow() {
        By firstRow = By.cssSelector("[data-testid='queue-table'] tbody tr[data-testid^='ticket-row-']");
        String id = visible(firstRow).getDomAttribute("data-testid").replace("ticket-row-", "");
        click(firstRow);
        return new TicketSheet(driver).waitUntilLoaded(id);
    }
}
