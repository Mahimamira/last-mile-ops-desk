package desk.tests;

import desk.base.BaseTest;
import desk.pages.DataTable;
import desk.pages.QueuePage;
import desk.pages.QueuePage.TicketRow;
import desk.pages.RoleSwitcher;
import desk.pages.TicketSheet;
import org.testng.annotations.Test;

import java.util.List;

import static org.testng.Assert.assertEquals;
import static org.testng.Assert.assertFalse;
import static org.testng.Assert.assertTrue;

/** Work queue: tab counts, what each tab shows, the kind filter, search, and opening a ticket. */
public class QueueTest extends BaseTest {

    @Test(description = "The count on every tab equals the rows in the table, and each tab only shows its tickets")
    public void tabsFilterTicketsAndCountsMatchRows() {
        QueuePage queue = new QueuePage(driver).open();

        for (String tab : QueuePage.TABS) {
            int badge = queue.tabCount(tab);
            queue.selectTab(tab);
            DataTable table = queue.table();
            table.waitForRowCount(badge);
            List<TicketRow> rows = queue.allRows();
            assertEquals(rows.size(), badge, "Rows read from the '" + tab + "' table");

            for (TicketRow t : rows) {
                switch (tab) {
                    case "open", "overdue" -> assertFalse(t.status().equals("Resolved"), tab + ": " + t);
                    case "mine" -> assertEquals(t.owner(), RoleSwitcher.AGENT, tab + ": " + t);
                    case "unassigned" -> assertEquals(t.owner(), "Unassigned", tab + ": " + t);
                    case "approval" -> assertEquals(t.status(), "Pending approval", tab + ": " + t);
                    case "resolved" -> assertEquals(t.status(), "Resolved", tab + ": " + t);
                    default -> throw new IllegalStateException(tab);
                }
                if (tab.equals("overdue")) assertTrue(t.due().endsWith("overdue"), "Overdue row due text: " + t);
            }
        }
    }

    @Test(description = "Filtering by kind shows only that kind of ticket")
    public void kindFilterShowsOnlyThatKind() {
        QueuePage queue = new QueuePage(driver).open();
        queue.selectTab("resolved");
        int before = queue.table().rowCount();

        queue.filterByKind("Delivery promise (SLA)");
        int after = queue.table().waitForRowCountToChange(before);

        assertTrue(after > 0 && after < before, "SLA filter should keep some rows, before=" + before + " after=" + after);
        queue.allRows().forEach(t -> assertEquals(t.kind(), "Delivery promise (SLA)", t.toString()));
    }

    @Test(description = "Typing a ticket id in the search box narrows the table to that one ticket")
    public void searchNarrowsTableToOneTicket() {
        QueuePage queue = new QueuePage(driver).open();
        DataTable table = queue.table();
        int before = table.rowCount();
        String ticketId = DataTable.cells(table.visibleRows().get(2)).get(QueuePage.COL_ID);

        table.search(ticketId);
        table.waitForRowCount(1);

        assertTrue(before > 1, "Need more than one row to start with");
        assertEquals(table.column(QueuePage.COL_ID), List.of(ticketId));
    }

    @Test(description = "A search with no match shows the empty message and 0 rows")
    public void searchWithNoMatchShowsEmptyState() {
        QueuePage queue = new QueuePage(driver).open();
        DataTable table = queue.table();

        table.search("no-such-ticket-xyz");
        table.waitForRowCount(0);

        assertTrue(table.showsEmptyMessage(), "Empty-state row should be shown");
        assertTrue(table.visibleRows().isEmpty());
    }

    @Test(description = "Clicking a row opens the ticket sheet with details and history")
    public void openTicketShowsDetailAndHistory() {
        QueuePage queue = new QueuePage(driver).open();
        queue.selectTab("resolved");

        TicketSheet sheet = queue.openFirstRow();

        assertTrue(sheet.isOpen());
        assertFalse(sheet.title().isBlank(), "Title");
        assertFalse(sheet.detail().isBlank(), "What is wrong");
        assertEquals(sheet.status(), "Resolved");
        assertFalse(sheet.field("Opened").isBlank(), "Opened date");
        List<String> history = sheet.history();
        assertFalse(history.isEmpty(), "History should list at least the 'created' event");
        assertTrue(history.get(0).contains("created"), "First history event: " + history.get(0));
        assertFalse(sheet.field("Reason").isBlank(), "A resolved ticket shows its resolution reason");

        sheet.close();
        assertFalse(sheet.isOpen(), "Sheet closes with Escape");
    }
}
