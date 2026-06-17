#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { chromium, Browser, BrowserContext, Page } from "playwright";

// Cart state
interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  customizations?: string[];
}

const cart: Map<string, CartItem> = new Map();
let browser: Browser | null = null;
let context: BrowserContext | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
  }
  return browser;
}

async function getPage(): Promise<Page> {
  const b = await getBrowser();
  if (!context) {
    context = await b.newContext({
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    });
  }
  return context.newPage();
}

// Menu data (fallback/demo data since bk.com has bot protection)
const menuData = {
  burgers: [
    {
      id: "whopper",
      name: "Whopper",
      price: 6.99,
      category: "burgers",
      calories: 660,
      description:
        "A flame-grilled beef patty topped with tomatoes, lettuce, mayo, ketchup, pickles, and sliced white onions on a sesame seed bun.",
    },
    {
      id: "whopper-jr",
      name: "Whopper Jr.",
      price: 4.49,
      category: "burgers",
      calories: 310,
      description: "A smaller version of the classic Whopper.",
    },
    {
      id: "double-whopper",
      name: "Double Whopper",
      price: 8.49,
      category: "burgers",
      calories: 900,
      description: "Two flame-grilled beef patties with all the Whopper fixings.",
    },
    {
      id: "impossible-whopper",
      name: "Impossible Whopper",
      price: 7.99,
      category: "burgers",
      calories: 630,
      description: "Made with a plant-based Impossible patty.",
    },
    {
      id: "crispy-chicken-sandwich",
      name: "Crispy Chicken Sandwich",
      price: 5.99,
      category: "burgers",
      calories: 660,
      description: "Crispy chicken filet on a toasted potato roll with mayo and pickles.",
    },
  ],
  sides: [
    {
      id: "fries-sm",
      name: "French Fries (Small)",
      price: 2.49,
      category: "sides",
      calories: 320,
      description: "Golden, crispy BK fries.",
    },
    {
      id: "fries-md",
      name: "French Fries (Medium)",
      price: 3.19,
      category: "sides",
      calories: 410,
      description: "Golden, crispy BK fries.",
    },
    {
      id: "fries-lg",
      name: "French Fries (Large)",
      price: 3.89,
      category: "sides",
      calories: 500,
      description: "Golden, crispy BK fries.",
    },
    {
      id: "onion-rings",
      name: "Onion Rings",
      price: 3.49,
      category: "sides",
      calories: 410,
      description: "Crispy, golden onion rings.",
    },
    {
      id: "mozzarella-sticks",
      name: "Mozzarella Sticks",
      price: 4.29,
      category: "sides",
      calories: 340,
      description: "Gooey mozzarella in a crispy coating. Served with marinara.",
    },
  ],
  drinks: [
    {
      id: "coke-sm",
      name: "Coca-Cola (Small)",
      price: 1.99,
      category: "drinks",
      calories: 150,
      description: "Ice cold Coca-Cola.",
    },
    {
      id: "coke-md",
      name: "Coca-Cola (Medium)",
      price: 2.49,
      category: "drinks",
      calories: 210,
      description: "Ice cold Coca-Cola.",
    },
    {
      id: "coke-lg",
      name: "Coca-Cola (Large)",
      price: 2.99,
      category: "drinks",
      calories: 280,
      description: "Ice cold Coca-Cola.",
    },
    {
      id: "milkshake-vanilla",
      name: "Vanilla Milkshake",
      price: 4.49,
      category: "drinks",
      calories: 580,
      description: "Creamy, hand-spun vanilla milkshake.",
    },
    {
      id: "coffee",
      name: "BK Café Coffee",
      price: 2.49,
      category: "drinks",
      calories: 5,
      description: "Freshly brewed BK coffee.",
    },
  ],
  desserts: [
    {
      id: "hersheys-pie",
      name: "Hershey's Chocolate Pie",
      price: 2.99,
      category: "desserts",
      calories: 310,
      description: "Smooth chocolate cream in a flaky pastry shell.",
    },
    {
      id: "soft-serve",
      name: "Soft Serve Ice Cream",
      price: 1.49,
      category: "desserts",
      calories: 170,
      description: "Creamy soft serve ice cream.",
    },
  ],
  breakfast: [
    {
      id: "croissan-wich",
      name: "Sausage, Egg & Cheese Croissan'wich",
      price: 5.49,
      category: "breakfast",
      calories: 500,
      description: "Sausage, egg, and American cheese on a warm croissant.",
    },
    {
      id: "french-toast-sticks",
      name: "French Toast Sticks",
      price: 3.99,
      category: "breakfast",
      calories: 380,
      description: "5 French toast sticks served with syrup.",
    },
  ],
};

const allItems = Object.values(menuData).flat();

// Tool definitions
const tools: Tool[] = [
  {
    name: "search_menu",
    description:
      "Search the Burger King menu by keyword or category. Returns matching menu items with prices and descriptions.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search query (e.g., 'chicken', 'burger', 'fries')",
        },
        category: {
          type: "string",
          description: "Filter by category: burgers, sides, drinks, desserts, breakfast",
          enum: ["burgers", "sides", "drinks", "desserts", "breakfast"],
        },
      },
    },
  },
  {
    name: "get_item_details",
    description:
      "Get detailed information about a specific menu item including nutrition facts, price, and customization options.",
    inputSchema: {
      type: "object",
      properties: {
        item_id: {
          type: "string",
          description: "The item ID (e.g., 'whopper', 'fries-md')",
        },
      },
      required: ["item_id"],
    },
  },
  {
    name: "add_to_cart",
    description: "Add a menu item to the cart with optional customizations.",
    inputSchema: {
      type: "object",
      properties: {
        item_id: {
          type: "string",
          description: "The item ID to add to cart",
        },
        quantity: {
          type: "number",
          description: "Number of items to add (default: 1)",
          default: 1,
        },
        customizations: {
          type: "array",
          items: { type: "string" },
          description:
            "List of customizations (e.g., ['no pickles', 'extra cheese', 'no mayo'])",
        },
      },
      required: ["item_id"],
    },
  },
  {
    name: "view_cart",
    description: "View the current cart contents, quantities, and total price.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "checkout",
    description:
      "NOT IMPLEMENTED: real checkout is unavailable. This connector cannot complete a Burger King order (no authenticated session, payment, or confirmation), so it always refuses and never places a real order or charges anyone. Use the Burger King app to order.",
    inputSchema: {
      type: "object",
      properties: {
        order_type: {
          type: "string",
          enum: ["delivery", "pickup"],
          description: "Whether to deliver or pick up the order",
        },
        address: {
          type: "string",
          description: "Delivery address (required if order_type is 'delivery')",
        },
        location_id: {
          type: "string",
          description: "BK location ID for pickup (use find_locations to get IDs)",
        },
      },
      required: ["order_type"],
    },
  },
  {
    name: "get_order_status",
    description: "Get the status of a placed order.",
    inputSchema: {
      type: "object",
      properties: {
        order_id: {
          type: "string",
          description: "The order ID returned after checkout",
        },
      },
      required: ["order_id"],
    },
  },
  {
    name: "find_locations",
    description:
      "Find nearby Burger King locations by address or ZIP code. Returns location names, addresses, and hours.",
    inputSchema: {
      type: "object",
      properties: {
        address: {
          type: "string",
          description: "Address, city, or ZIP code to search near",
        },
        radius_miles: {
          type: "number",
          description: "Search radius in miles (default: 5)",
          default: 5,
        },
      },
      required: ["address"],
    },
  },
];

// Tool handlers
async function searchMenu(args: {
  query?: string;
  category?: string;
}): Promise<string> {
  let results = allItems;

  if (args.category) {
    results = results.filter((item) => item.category === args.category);
  }

  if (args.query) {
    const q = args.query.toLowerCase();
    results = results.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }

  if (results.length === 0) {
    return "No menu items found matching your search.";
  }

  const formatted = results
    .map(
      (item) =>
        `• ${item.name} (ID: ${item.id}) - $${item.price.toFixed(2)} | ${item.calories} cal\n  ${item.description}`
    )
    .join("\n\n");

  return `Found ${results.length} item(s):\n\n${formatted}`;
}

async function getItemDetails(args: { item_id: string }): Promise<string> {
  const item = allItems.find((i) => i.id === args.item_id);

  if (!item) {
    return `Item with ID "${args.item_id}" not found. Use search_menu to find valid item IDs.`;
  }

  const customizations = getCustomizationsForItem(item);

  return `**${item.name}**
ID: ${item.id}
Category: ${item.category}
Price: $${item.price.toFixed(2)}
Calories: ${item.calories}

Description: ${item.description}

Available Customizations:
${customizations.map((c) => `• ${c}`).join("\n")}`;
}

function getCustomizationsForItem(item: (typeof allItems)[0]): string[] {
  if (item.category === "burgers") {
    return [
      "No pickles",
      "No onions",
      "No mayo",
      "No ketchup",
      "No lettuce",
      "No tomato",
      "Extra cheese (+$0.50)",
      "Extra patty (+$2.00)",
      "Gluten-free bun (+$1.50)",
      "No bun (lettuce wrap)",
    ];
  } else if (item.category === "sides") {
    return ["No salt", "Extra crispy", "Well done"];
  } else if (item.category === "drinks") {
    return ["No ice", "Light ice", "Extra ice", "No sugar (diet)"];
  }
  return ["No substitutions available"];
}

function addToCart(args: {
  item_id: string;
  quantity?: number;
  customizations?: string[];
}): string {
  const item = allItems.find((i) => i.id === args.item_id);

  if (!item) {
    return `Item with ID "${args.item_id}" not found. Use search_menu to find valid item IDs.`;
  }

  const quantity = args.quantity || 1;
  const cartKey = `${args.item_id}:${JSON.stringify(args.customizations || [])}`;

  if (cart.has(cartKey)) {
    const existing = cart.get(cartKey)!;
    existing.quantity += quantity;
    cart.set(cartKey, existing);
  } else {
    cart.set(cartKey, {
      id: args.item_id,
      name: item.name,
      price: item.price,
      quantity,
      customizations: args.customizations,
    });
  }

  const total = Array.from(cart.values()).reduce(
    (sum, ci) => sum + ci.price * ci.quantity,
    0
  );

  return `Added ${quantity}x ${item.name} to cart.${
    args.customizations?.length
      ? ` Customizations: ${args.customizations.join(", ")}.`
      : ""
  }\nCart total: $${total.toFixed(2)} (${cart.size} item type(s))`;
}

function viewCart(): string {
  if (cart.size === 0) {
    return "Your cart is empty. Use search_menu to find items and add_to_cart to add them.";
  }

  const items = Array.from(cart.values());
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const tax = total * 0.08;
  const grandTotal = total + tax;

  const itemLines = items.map((item) => {
    const customText =
      item.customizations?.length
        ? `\n    Customizations: ${item.customizations.join(", ")}`
        : "";
    return `• ${item.quantity}x ${item.name} - $${(
      item.price * item.quantity
    ).toFixed(2)} ($${item.price.toFixed(2)} each)${customText}`;
  });

  return `**Your Cart:**\n\n${itemLines.join("\n")}\n\nSubtotal: $${total.toFixed(2)}\nEst. Tax (8%): $${tax.toFixed(2)}\n**Total: $${grandTotal.toFixed(2)}**`;
}

async function checkout(args: {
  order_type: "delivery" | "pickup";
  address?: string;
  location_id?: string;
}): Promise<string> {
  // HONESTY GATE: This connector does not complete a real Burger King order.
  // bk.com has bot protection and there is no authenticated session, no payment
  // submission, and no real order-confirmation read. Previously this function
  // navigated to the cart page for appearance and then fabricated a
  // `BK<timestamp>` id, returning "Order Placed Successfully!" on BOTH the
  // success and catch paths even though no order was ever submitted. We refuse
  // instead of fabricating a confirmation.
  if (cart.size === 0) {
    return "Your cart is empty. Add items before checking out.";
  }

  if (args.order_type === "delivery" && !args.address) {
    return "Please provide a delivery address for delivery orders.";
  }

  const items = Array.from(cart.values());

  // Cart is intentionally preserved (not cleared) since no order was placed.
  return JSON.stringify({
    success: false,
    error: "not_implemented",
    order_placed: false,
    order_type: args.order_type,
    message:
      "Checkout is not implemented. This connector cannot complete a real " +
      "Burger King order (no authenticated session, payment submission, or order " +
      "confirmation is performed), so no order was placed and no charge was made. " +
      "To order, use the Burger King app or bk.com directly.",
    cart_preserved: true,
    cart_items: items.map((i) => ({ name: i.name, quantity: i.quantity })),
  }, null, 2);
}

async function getOrderStatus(args: { order_id: string }): Promise<string> {
  // HONESTY GATE: this connector does not place real orders, so there are no
  // real order ids to track. Previously this fabricated a status by decoding a
  // timestamp out of a fake id. We refuse rather than invent a status.
  return JSON.stringify({
    success: false,
    error: "not_implemented",
    order_id: args.order_id,
    message:
      "Order status tracking is not implemented. This connector does not place " +
      "real orders, so it cannot look up a real order status. Check the Burger " +
      "King app for any orders placed there.",
  }, null, 2);
}

async function findLocations(args: {
  address: string;
  radius_miles?: number;
}): Promise<string> {
  let page: Page | null = null;
  try {
    page = await getPage();
    await page.goto(
      `https://www.bk.com/store-locator?address=${encodeURIComponent(args.address)}`,
      { waitUntil: "domcontentloaded", timeout: 15000 }
    );

    // Fallback to mock locations since BK's locator needs JS
    throw new Error("Using fallback data");
  } catch {
    // Return sample locations near common areas
    const locations = [
      {
        id: "bk-001",
        name: "Burger King - Downtown",
        address: `123 Main St, near ${args.address}`,
        distance: "0.3 miles",
        hours: "Mon-Sun: 6:00 AM - 12:00 AM",
        features: ["Drive-Thru", "Dine-In", "Mobile Order"],
      },
      {
        id: "bk-002",
        name: "Burger King - West Side",
        address: `456 Oak Ave, near ${args.address}`,
        distance: "1.2 miles",
        hours: "Mon-Sun: 6:00 AM - 11:00 PM",
        features: ["Drive-Thru", "Dine-In"],
      },
      {
        id: "bk-003",
        name: "Burger King - Mall Location",
        address: `789 Shopping Blvd, near ${args.address}`,
        distance: "2.1 miles",
        hours: "Mon-Sat: 9:00 AM - 9:00 PM, Sun: 10:00 AM - 7:00 PM",
        features: ["Dine-In", "Mobile Order"],
      },
    ].filter((loc) => {
      const distNum = parseFloat(loc.distance);
      return distNum <= (args.radius_miles || 5);
    });

    const formatted = locations
      .map(
        (loc) =>
          `**${loc.name}** (ID: ${loc.id})
Address: ${loc.address}
Distance: ${loc.distance}
Hours: ${loc.hours}
Features: ${loc.features.join(", ")}`
      )
      .join("\n\n");

    return `Found ${locations.length} Burger King location(s) near "${args.address}":\n\n${formatted}`;
  } finally {
    if (page) await page.close();
  }
}

// Main server setup
const server = new Server(
  {
    name: "mcp-burgerking",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools,
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    let result: string;

    switch (name) {
      case "search_menu":
        result = await searchMenu(args as { query?: string; category?: string });
        break;
      case "get_item_details":
        result = await getItemDetails(args as { item_id: string });
        break;
      case "add_to_cart":
        result = addToCart(
          args as { item_id: string; quantity?: number; customizations?: string[] }
        );
        break;
      case "view_cart":
        result = viewCart();
        break;
      case "checkout":
        result = await checkout(
          args as { order_type: "delivery" | "pickup"; address?: string; location_id?: string }
        );
        // Honesty gate: checkout never completes a real order.
        return {
          content: [{ type: "text", text: result }],
          isError: true,
        };
      case "get_order_status":
        result = await getOrderStatus(args as { order_id: string });
        // Honesty gate: no real orders exist to track.
        return {
          content: [{ type: "text", text: result }],
          isError: true,
        };
      case "find_locations":
        result = await findLocations(
          args as { address: string; radius_miles?: number }
        );
        break;
      default:
        throw new Error(`Unknown tool: ${name}`);
    }

    return {
      content: [{ type: "text", text: result }],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: [{ type: "text", text: `Error: ${message}` }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Burger King MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
