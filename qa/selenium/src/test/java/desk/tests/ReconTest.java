package desk.tests;

import desk.base.BaseTest;
import desk.pages.DataTable;
import desk.pages.ReconPage;
import desk.pages.TicketSheet;
import org.testng.annotations.Test;

import java.util.List;

import static org.testng.Assert.assertEquals;
import static org.testng.Assert.assertFalse;
import static org.testng.Assert.assertNotEquals;
import static org.testng.Assert.assertTrue;

/** COD reconciliation: match today's sample remittance file; problem lines become tickets. */
public class ReconTest extends BaseTest {

    @Test(description = "Matching the sample remittance shows the summary cards and problem lines with ticket links")
    public void matchSampleRemittanceShowsGapsAndTickets() {
        ReconPage recon = new ReconPage(driver).open();
        List<String> runsBefore = recon.runIds();

        String fileLabel = recon.useTodaysSample();
        assertTrue(fileLabel.contains(".csv"), "File label: " + fileLabel);
        String runId = recon.matchAgainstOrders();

        assertFalse(runsBefore.contains(runId), "A new run should be created");
        assertTrue(recon.runIds().contains(runId), "The new run is listed under 'Past remittance files'");
        assertEquals(recon.summaryCardCount(), 4, "Summary cards");
        for (String card : ReconPage.SUMMARY_CARDS) {
            assertTrue(recon.summaryValue(card).matches(".*\\d.*"), card + " shows " + recon.summaryValue(card));
        }

        // Default filter is "Only problems": no Matched line, and problem lines link to their tickets.
        DataTable lines = recon.lines();
        assertTrue(lines.rowCount() > 0, "The sample has deliberate gaps");
        for (String status : lines.column(ReconPage.COL_STATUS)) {
            assertNotEquals(status, "Matched");
        }
        assertTrue(lines.column(ReconPage.COL_TICKET).stream().anyMatch(t -> t.startsWith("TKT-")),
                "At least one problem line should link to a ticket");
        stepScreenshot("recon_result");

        // Following a ticket link opens that ticket in the work queue.
        String ticketId = recon.openFirstLineTicket();
        TicketSheet sheet = new TicketSheet(driver).waitUntilLoaded(ticketId);
        assertTrue(sheet.description().startsWith("COD money gap"), sheet.description());
    }
}
