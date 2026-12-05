package desk.tests;

import desk.base.BaseTest;
import desk.pages.DataTable;
import desk.pages.DocumentsPage;
import org.testng.SkipException;
import org.testng.annotations.Test;

import java.util.List;

import static org.testng.Assert.assertEquals;
import static org.testng.Assert.assertTrue;

/** Invoice check: run the server-side OCR on a Pending invoice and compare it with the order. */
public class DocumentsTest extends BaseTest {

    @Test(description = "Run OCR on a Pending invoice: field comparison appears and the status matches the result")
    public void runOcrOnPendingInvoice() {
        DocumentsPage documents = new DocumentsPage(driver).open();
        DataTable table = documents.table();
        int all = table.rowCount();
        table.search("Pending");
        table.waitForRowCountToChange(all);
        if (table.visibleRows().isEmpty()) throw new SkipException("No Pending invoice in the seed data");
        String docId = DataTable.cells(table.visibleRows().get(0)).get(0);

        documents.openDocument(docId);
        assertEquals(documents.sheetStatus(), "Pending");
        assertTrue(documents.invoiceImageWidth() > 0, "Invoice image should load");

        documents.runOcr();
        stepScreenshot("ocr_result");

        List<List<String>> checks = documents.ocrChecks();
        assertEquals(checks.size(), 3, "Order ref, customer name and amount are compared");
        // QA-BUG-17: the sheet was stuck at 384 px and the third column ("Invoice says") was cut off.
        assertTrue(documents.sheetWidth() >= 600, "Document sheet width: " + documents.sheetWidth());
        assertTrue(!documents.checksTableIsCutOff(), "The comparison table fits inside the sheet");
        checks.forEach(row -> assertTrue(row.get(3).contains("yes") || row.get(3).contains("no"), row.toString()));

        // The outcome must agree with the comparison: all 3 match -> Verified, otherwise Mismatch + ticket.
        if (documents.allFieldsMatch()) {
            documents.waitForToast(docId + " verified");
            assertEquals(documents.sheetStatus(), "Verified");
        } else {
            String toast = documents.waitForToast("invoice does not match");
            assertTrue(toast.contains("Ticket TKT-"), "A ticket is raised for a mismatch: " + toast);
            assertEquals(documents.sheetStatus(), "Mismatch");
        }
    }
}
