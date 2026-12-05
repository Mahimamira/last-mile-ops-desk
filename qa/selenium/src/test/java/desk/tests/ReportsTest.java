package desk.tests;

import desk.base.BaseTest;
import desk.pages.DataTable;
import desk.pages.ReportsPage;
import org.testng.annotations.Test;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;

import static org.testng.Assert.assertEquals;
import static org.testng.Assert.assertTrue;

/** Reports & audit: three CSV downloads that really return CSV, and an audit trail with rows. */
public class ReportsTest extends BaseTest {

    @Test(description = "The 3 download links point to CSV reports that return HTTP 200 with a header row")
    public void threeDownloadLinksReturnCsv() throws Exception {
        ReportsPage reports = new ReportsPage(driver).open();

        List<String> urls = reports.downloadUrls();
        assertEquals(urls.size(), 3, "Download links");
        assertTrue(urls.get(0).endsWith("/api/reports/open-tickets.csv"), urls.toString());
        assertTrue(urls.get(1).endsWith("/api/reports/couriers.csv"), urls.toString());
        assertTrue(urls.get(2).endsWith("/api/reports/audit.csv"), urls.toString());

        // Check each file over HTTP (a headless browser download cannot be asserted as easily).
        for (String url : urls) {
            HttpResponse<String> res = HTTP.send(HttpRequest.newBuilder(URI.create(url)).build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(res.statusCode(), 200, url);
            assertTrue(res.headers().firstValue("content-type").orElse("").contains("csv"), url + " content-type");
            String header = res.body().lines().findFirst().orElse("");
            assertTrue(header.contains(","), url + " first line should be a CSV header: " + header);
        }
    }

    @Test(description = "The audit trail lists actions and can be searched")
    public void auditTrailHasRowsAndSearchWorks() {
        DataTable audit = new ReportsPage(driver).open().auditTable();
        int all = audit.rowCount();
        assertTrue(all > 0, "Audit trail should not be empty");

        audit.search("ticket.created");
        int created = audit.waitForRowCountToChange(all);

        assertTrue(created > 0, "There should be ticket.created entries");
        for (String action : audit.column(2)) {
            assertEquals(action, "ticket.created");
        }
    }
}
