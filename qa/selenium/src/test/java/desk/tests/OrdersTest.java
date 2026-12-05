package desk.tests;

import desk.base.BaseTest;
import desk.pages.DataTable;
import desk.pages.OrdersPage;
import org.testng.annotations.Test;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.testng.Assert.assertEquals;
import static org.testng.Assert.assertTrue;

/** Orders: the "Late only" toggle, the courier filter and the search box reduce the rows to the right ones. */
public class OrdersTest extends BaseTest {

    @Test(description = "'Late only' keeps only late orders, and switching it off restores all rows")
    public void lateOnlyFilterShowsOnlyLateOrders() {
        OrdersPage orders = new OrdersPage(driver).open();
        DataTable table = orders.table();
        int all = table.rowCount();

        orders.toggleLateOnly();
        int late = table.waitForRowCountToChange(all);

        assertTrue(late > 0 && late < all, "Late orders: " + late + " of " + all);
        for (String promised : table.column(OrdersPage.COL_PROMISED)) {
            assertTrue(promised.contains("late"), "Row is not late: " + promised);
        }

        orders.toggleLateOnly();
        table.waitForRowCount(all);
    }

    @Test(description = "Picking a courier shows only that courier's orders")
    public void courierFilterShowsOnlyThatCourier() {
        OrdersPage orders = new OrdersPage(driver).open();
        DataTable table = orders.table();
        int all = table.rowCount();

        String courier = orders.filterByCourier(1); // 0 is "All couriers"
        int filtered = table.waitForRowCountToChange(all);

        assertTrue(filtered > 0 && filtered < all, courier + ": " + filtered + " of " + all);
        for (String c : table.column(OrdersPage.COL_COURIER)) {
            assertEquals(c, courier);
        }
    }

    @Test(description = "Searching an AWB finds its order (regression for QA-BUG-15)")
    public void searchByAwbFindsTheOrder() throws Exception {
        // Take a real order and its AWB from the API, then look for it by AWB on the page.
        String body = HTTP.send(HttpRequest.newBuilder(URI.create(BASE_URL + "/api/orders")).build(),
                HttpResponse.BodyHandlers.ofString()).body();
        Matcher m = Pattern.compile("\"order_id\":\"(ORD-[0-9]+)\"[^}]*?\"awb\":\"([A-Z]{2}[0-9]+)\"").matcher(body);
        assertTrue(m.find(), "No order with an AWB in /api/orders");
        String orderId = m.group(1), awb = m.group(2);

        OrdersPage orders = new OrdersPage(driver).open();
        DataTable table = orders.table();
        table.search(awb);
        table.waitForRowCount(1);
        assertEquals(table.column(OrdersPage.COL_ORDER), List.of(orderId), "Search for " + awb);
    }
}
