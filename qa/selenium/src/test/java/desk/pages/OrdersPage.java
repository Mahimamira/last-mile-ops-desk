package desk.pages;

import org.openqa.selenium.WebDriver;

/** Orders ("/orders"): the order table with status / courier / payment filters and a "Late only" toggle. */
public class OrdersPage extends BasePage {

    /** Column positions in the orders table. */
    public static final int COL_ORDER = 0, COL_COURIER = 5, COL_STATUS = 6, COL_PROMISED = 7;

    public OrdersPage(WebDriver driver) {
        super(driver);
    }

    public OrdersPage open() {
        open("/orders");
        table().waitUntilShown();
        waitForHydration(testId("filter-late"));
        return this;
    }

    public DataTable table() {
        return new DataTable(driver, "orders-table");
    }

    public OrdersPage toggleLateOnly() {
        click(testId("filter-late"));
        return this;
    }

    /** Picks the courier at {@code index} in the courier filter (0 = "All couriers") and returns its name. */
    public String filterByCourier(int index) {
        return chooseOption(testId("filter-courier"), index);
    }

    public String filterByStatus(String status) {
        return chooseOption(testId("filter-status"), status);
    }
}
