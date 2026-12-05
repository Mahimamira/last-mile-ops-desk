package desk.tests;

import desk.base.BaseTest;
import desk.pages.OverviewPage;
import desk.pages.TicketSheet;
import org.testng.annotations.Test;

import java.util.Map;

import static org.testng.Assert.assertEquals;
import static org.testng.Assert.assertFalse;
import static org.testng.Assert.assertTrue;

/** Overview: the 8 KPI cards, the three tables, and the link from "Needs attention now" into the queue. */
public class OverviewTest extends BaseTest {

    @Test(description = "Overview shows all 8 KPI cards, each with a value")
    public void showsEightKpiCardsWithValues() {
        OverviewPage overview = new OverviewPage(driver).open();

        assertEquals(overview.kpiCardCount(), 8, "Number of KPI cards");
        Map<String, String> values = overview.kpiValues();
        values.forEach((id, value) -> {
            assertFalse(value.isBlank(), id + " has no value");
            assertTrue(value.matches(".*\\d.*"), id + " should show a number but shows '" + value + "'");
        });
        assertEquals(overview.kpiLabel("kpi-open"), "Open tickets");
        assertEquals(overview.kpiLabel("kpi-approval"), "Waiting for approval");
    }

    @Test(description = "Needs-attention, courier scorecard and team tables all have rows")
    public void showsAttentionCourierAndTeamTables() {
        OverviewPage overview = new OverviewPage(driver).open();

        assertFalse(overview.tableRows("attention-table").isEmpty(), "Needs attention now is empty");
        assertFalse(overview.tableRows("courier-table").isEmpty(), "Courier scorecard is empty");
        assertFalse(overview.tableRows("team-table").isEmpty(), "Team table is empty");
    }

    @Test(description = "A ticket link in 'Needs attention now' opens that ticket in the work queue")
    public void attentionTicketLinkOpensTicketSheet() {
        OverviewPage overview = new OverviewPage(driver).open();

        String ticketId = overview.openFirstAttentionTicket();
        TicketSheet sheet = new TicketSheet(driver).waitUntilLoaded(ticketId);

        assertTrue(overview.currentPath().startsWith("/queue?ticket=" + ticketId), "URL: " + overview.currentPath());
        assertTrue(sheet.headerText().contains(ticketId));
        assertFalse(sheet.detail().isBlank(), "Ticket detail should not be empty");
    }
}
