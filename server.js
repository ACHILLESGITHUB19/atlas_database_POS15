import express from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import path from "path";
import { fileURLToPath } from 'url';

import { connectDB, User, Product, Category, Order, Stats } from "./config/database.js";
import categoryRoutes from "./routes/categoryroute.js";
import productRoutes from "./routes/productroute.js";

dotenv.config();
if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET not defined in .env");
}

const app = express();

// Fix for __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

await connectDB();

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(process.cwd(), "public")));
app.use('/images', express.static(path.join(process.cwd(), "images")));
app.set("view engine", "ejs");

app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);

const pages = ["login", "register", "order"];
pages.forEach(page => {
  app.get(`/${page.toLowerCase()}`, (req, res) => res.render(page));
});

const verifyToken = (req, res, next) => {
  try {
    const token = req.cookies.token;
    if (!token) return res.redirect("/login");

    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    console.error("Token verification failed:", err);
    res.clearCookie("token");
    res.redirect("/login");
  }
};

app.get('/', (req, res) => {
  res.redirect('/login');
});

app.get('/settings/')

app.post("/register", async (req, res) => {
  try {
    const { user, pass, role } = req.body;
    if (!user || !pass) return res.status(400).json({  
      message: "Username and password are required" 
    });

    const existingUser = await User.findOne({ username: user });
    if (existingUser) return res.status(409).json({ 
      message: "User already exists" 
    });

    const hashedPassword = bcrypt.hashSync(pass, 10);
    const newUser = new User({ 
      username: user, 
      password: hashedPassword, 
      role: role || "staff" 
    });

    await newUser.save(); 
    res.status(201).json({  
      message: "Account has been registered successfully" 
    });
  } catch (err) {
    console.error("REGISTER ERROR:", err);
    res.status(500).json({ 
      message: "Server error: " + err.message 
    });
  }
});

app.post("/login", async (req, res) => {
  try {
    const { user, pass } = req.body;

    const existingUser = await User.findOne({ username: user });
    if (!existingUser) return res.status(404).send("User not found");

    const isMatch = bcrypt.compareSync(pass, existingUser.password);
    if (!isMatch) return res.status(401).send("Invalid password");

    const token = jwt.sign(
      { id: existingUser._id, username: existingUser.username, role: existingUser.role },
      process.env.JWT_SECRET,
      { expiresIn: "365d" }
    );

    res.cookie("token", token, { 
      httpOnly: true, 
      sameSite: "strict", 
      maxAge: 1000 * 60 * 60 * 24 * 365 
    });

    if (existingUser.role === "admin") return res.redirect("/admindashboard");
    res.redirect("/staffdashboard");
  } catch (err) {
    console.error("LOGIN ERROR:", err);
    res.status(500).send("Login error");
  }
});

app.post('/api/orders', async (req, res) => {
  try {
    const orderData = req.body;
    
    // Validate required data
    if (!orderData.items || !orderData.items.length) {
      return res.status(400).json({ 
        success: false, 
        message: "No items in order" 
      });
    }
    
    if (!orderData.total || orderData.total <= 0) {
      return res.status(400).json({ 
        success: false, 
        message: "Total amount is required and must be greater than 0" 
      });
    }
    
    if (!orderData.payment || !orderData.payment.amountPaid) {
      return res.status(400).json({ 
        success: false, 
        message: "Payment amount is required" 
      });
    }
    
    // Calculate change if needed
    const amountPaid = orderData.payment.amountPaid || 0;
    const total = orderData.total || 0;
    const change = amountPaid - total;
    
    if (change < 0) {
      return res.status(400).json({ 
        success: false, 
        message: "Insufficient payment amount" 
      });
    }
    
    // Ensure order has a type
    if (!orderData.type) {
      orderData.type = "Dine In"; // default
    }
    
    // Ensure payment method is set
    const paymentMethod = orderData.payment?.method || "cash";
    
    // Create order with updated schema
    const order = new Order({
      items: orderData.items.map(item => ({
        name: item.name || "Unknown Item",
        price: item.price || 0,
        quantity: item.quantity || 1,
        size: item.size || "Regular",
        image: item.image || 'default_food.jpg'
      })),
      subtotal: orderData.subtotal || 0,
      tax: orderData.tax || 0,
      total: orderData.total,
      payment: {
        method: paymentMethod,
        amountPaid: amountPaid,
        change: change,
        status: "completed"
      },
      type: orderData.type,
      status: "completed",
      notes: orderData.notes || ""
    });
    
    // Save to database
    const savedOrder = await order.save();
    console.log('Order saved to MongoDB:', savedOrder._id);
    
    // Update stock for products
    try {
      for (const item of orderData.items) {
        if (item.id) {
          const product = await Product.findById(item.id);
          if (product && product.stock !== undefined) {
            const newStock = Math.max(0, product.stock - (item.quantity || 1));
            await Product.findByIdAndUpdate(item.id, { stock: newStock });
          }
        }
      }
    } catch (stockError) {
      console.error('Stock update error (non-critical):', stockError);
    }
    
    // Update stats
    try {
      if (Stats && typeof Stats.updateStats === 'function') {
        await Stats.updateStats({
          ...orderData,
          payment: {
            method: paymentMethod,
            amountPaid: amountPaid
          }
        });
      }
    } catch (statsError) {
      console.error('Stats update error (non-critical):', statsError);
    }
    
    res.json({ 
      success: true, 
      orderId: savedOrder._id,
      orderNumber: savedOrder.orderNumber,
      message: "Payment and order processed successfully",
      change: change
    });
    
  } catch (error) {
    console.error('Order creation error:', error);
    res.status(500).json({ 
      success: false, 
      message: error.message || "Failed to save order to database"
    });
  }
});

app.get('/api/stats', async (req, res) => {
  try {
    // Check if Stats model has getDashboardStats method
    if (Stats && typeof Stats.getDashboardStats === 'function') {
      const stats = await Stats.getDashboardStats();
      return res.json(stats);
    } else {
      // Fallback to manual calculation
      const totalOrders = await Order.countDocuments();
      const ordersToday = await Order.countDocuments({
        createdAt: {
          $gte: new Date(new Date().setHours(0, 0, 0, 0))
        }
      });
      
      const totalRevenueResult = await Order.aggregate([
        { $group: { _id: null, total: { $sum: "$total" } } }
      ]);
      
      const totalRevenue = totalRevenueResult[0]?.total || 0;
      
      const paymentStats = await Order.aggregate([
        { $group: { _id: "$payment.method", count: { $sum: 1 } } }
      ]);
      
      const paymentStatsObj = {
        cash: 0,
        card: 0,
        online: 0,
        wallet: 0
      };
      
      paymentStats.forEach(stat => {
        if (stat._id && paymentStatsObj[stat._id] !== undefined) {
          paymentStatsObj[stat._id] = stat.count;
        }
      });
      
      const recentOrders = await Order.find()
        .sort({ createdAt: -1 })
        .limit(10)
        .lean();
      
      res.json({
        totalOrders,
        ordersToday,
        totalRevenue,
        paymentStats: paymentStatsObj,
        recentOrders
      });
    }
  } catch (error) {
    console.error('Stats fetch error:', error);
    res.status(500).json({ 
      error: error.message 
    });
  }
});

async function initializeDatabase() {
  try {
    const categoryCount = await Category.countDocuments();
    
    if (categoryCount === 0) {
      console.log("Initializing database with default categories...");
      
      const defaultCategories = [
        "Rice", "Sizzling", "Party", "Drink", "Cafe", "Milk", "Frappe", 
        "Snack & Appetizer", "Budget Meals Served with Rice", "Specialties"
      ];
      
      for (const catName of defaultCategories) {
        await Category.findOneAndUpdate(
          { name: catName },
          { $setOnInsert: { name: catName } },
          { upsert: true, new: true }
        );
      }
      
      console.log("Default categories created.");
    }
    
    const adminCount = await User.countDocuments({ role: "admin" });
    
    if (adminCount === 0) {
      const adminUser = new User({
        username: "admin",
        password: bcrypt.hashSync("admin123", 10),
        role: "admin"
      });
      
      await adminUser.save();
      console.log("Default admin user created: admin / admin123");
    }
    
    const staffCount = await User.countDocuments({ role: "staff" });
    
    if (staffCount === 0) {
      const staffUser = new User({
        username: "staff",
        password: bcrypt.hashSync("staff123", 10),
        role: "staff"
      });
      await staffUser.save();
      console.log("Default staff user created: staff / staff123");
    }
    
    const productCount = await Product.countDocuments();
    
    if (productCount === 0) {
      const categories = await Category.find();
      const categoryMap = {};
      categories.forEach(cat => {
        categoryMap[cat.name] = cat._id;
      });
      
      const defaultProducts = [
        { name: "Korean Spicy Bulgogi (Pork)", price: 158, category: "Rice", image: "korean_spicy_bulgogi.jpg" },
        { name: "Korean Salt and Pepper (Pork)", price: 158, category: "Rice", image: "korean_salt_pepper_pork.jpg" },
        { name: "Crispy Pork Lechon Kawali", price: 158, category: "Rice", image: "lechon_kawali.jpg" },
        { name: "Cream Dory Fish Fillet", price: 138, category: "Rice", image: "cream_dory.jpg" },
        { name: "Buttered Honey Chicken", price: 128, category: "Rice", image: "buttered_honey_chicken.jpg" },
        { name: "Buttered Spicy Chicken", price: 128, category: "Rice", image: "buttered_spicy_chicken.jpg" },
        { name: "Chicken Adobo", price: 128, category: "Rice", image: "chicken_adobo.jpg" },
        { name: "Pork Shanghai", price: 128, category: "Rice", image: "pork_shanghai.jpg" },
        
        { name: "Sizzling Pork Sisig", price: 168, category: "Sizzling", image: "pork_sisig.jpg" },
        { name: "Sizzling Liempo", price: 168, category: "Sizzling", image: "liempo.jpg" },
        { name: "Sizzling Porkchop", price: 148, category: "Sizzling", image: "porkchop.jpg" },
        { name: "Sizzling Fried Chicken", price: 148, category: "Sizzling", image: "fried_chicken.jpg" },
        
        { name: "Pancit Bihon (S)", price: 300, category: "Party", image: "pancit_bihon_small.jpg" },
        { name: "Pancit Bihon (M)", price: 500, category: "Party", image: "pancit_bihon_medium.jpg" },
        { name: "Pancit Bihon (L)", price: 700, category: "Party", image: "pancit_bihon_large.jpg" },
        { name: "Pancit Canton (S)", price: 300, category: "Party", image: "pancit_canton_small.jpg" },
        { name: "Pancit Canton (M)", price: 500, category: "Party", image: "pancit_canton_medium.jpg" },
        { name: "Pancit Canton (L)", price: 700, category: "Party", image: "pancit_canton_large.jpg" },
        { name: "Spaghetti (S)", price: 400, category: "Party", image: "spaghetti_small.jpg" },
        { name: "Spaghetti (M)", price: 700, category: "Party", image: "spaghetti_medium.jpg" },
        { name: "Spaghetti (L)", price: 1000, category: "Party", image: "spaghetti_large.jpg" },
        
        { name: "Cucumber Lemonade (Glass)", price: 38, category: "Drink", image: "cucumber_lemonade.jpg" },
        { name: "Cucumber Lemonade (Pitcher)", price: 108, category: "Drink", image: "cucumber_lemonade_pitcher.jpg" },
        { name: "Blue Lemonade (Glass)", price: 38, category: "Drink", image: "blue_lemonade.jpg" },
        { name: "Blue Lemonade (Pitcher)", price: 108, category: "Drink", image: "blue_lemonade_pitcher.jpg" },
        { name: "Red Tea (Glass)", price: 38, category: "Drink", image: "red_tea.jpg" },
        { name: "Soda (Mismo)", price: 28, category: "Drink", image: "soda.jpg" },
        { name: "Soda 1.5L", price: 118, category: "Drink", image: "soda_1.5L.jpg" },
        
        { name: "Cafe Americano Tall", price: 88, category: "Cafe", image: "cafe_americano.jpg" },
        { name: "Cafe Americano Grande", price: 108, category: "Cafe", image: "cafe_americano_grande.jpg" },
        { name: "Cafe Latte Tall", price: 108, category: "Cafe", image: "cafe_latte.jpg" },
        { name: "Cafe Latte Grande", price: 128, category: "Cafe", image: "cafe_latte_grande.jpg" },
        { name: "Caramel Macchiato Tall", price: 108, category: "Cafe", image: "caramel_macchiato.jpg" },
        { name: "Caramel Macchiato Grande", price: 128, category: "Cafe", image: "caramel_macchiato_grande.jpg" },
        
        { name: "Milk Tea Regular HC", price: 68, category: "Milk", image: "milk_tea.jpg" },
        { name: "Milk Tea Regular MC", price: 88, category: "Milk", image: "milk_tea_mc.jpg" },
        { name: "Matcha Green Tea HC", price: 78, category: "Milk", image: "matcha_green_tea.jpg" },
        { name: "Matcha Green Tea MC", price: 88, category: "Milk", image: "matcha_green_tea_mc.jpg" },
        
        { name: 'Matcha Green Tea HC', price: 108, category: 'Frappe', image: 'matcha_frappe.png' },
        { name: 'Matcha Green Tea MC', price: 138, category: 'Frappe', image: 'matcha_frappe_mc.png' },
        { name: 'Cookies & Cream HC', price: 98, category: 'Frappe', image: 'cookies_cream_frappe.png' },
        { name: 'Cookies & Cream MC', price: 128, category: 'Frappe', image: 'cookies_cream_frappe_mc.png' },
        { name: 'Strawberry&Cream HC', price: 180, category: 'Frappe', image: 'Strawberr_Cream_frappe_HC.png'},

        { name: "Cheesy Nachos", price: 88, category: "Snack & Appetizer", image: "cheesy_nachos.jpg" },
        { name: "Nachos Supreme", price: 108, category: "Snack & Appetizer", image: "nachos_supreme.jpg" },
        { name: "French fries", price: 58, category: "Snack & Appetizer", image: "french_fries.jpg" },
        { name: "Clubhouse Sandwich", price: 118, category: "Snack & Appetizer", image: "clubhouse_sandwich.jpg" },
        { name: "Fish and Fries", price: 128, category: "Snack & Appetizer", image: "fish_fries.jpg" },
        { name: "Cheesy Dynamite Lumpia", price: 88, category: "Snack & Appetizer", image: "cheesy_dynamite.jpg" },

        { name: "Fried Chicken", price: 78, category: "Budget Meals Served with Rice", image: "fried_chicken_meal.jpg" },
        { name: "Buttered Honey Chicken", price: 78, category: "Budget Meals Served with Rice", image: "buttered_honey_chicken_meal.jpg" },
        { name: "Buttered Spicy Chicken", price: 78, category: "Budget Meals Served with Rice", image: "buttered_spicy_chicken_meal.jpg" },
        { name: "Tinapa Rice", price: 108, category: "Budget Meals Served with Rice", image: "tinapa_rice.jpg" },
        { name: "Fried Rice", price: 128, category: "Budget Meals Served with Rice", image: "fried_rice.jpg" },
        { name: "Plain Rice", price: 18, category: "Budget Meals Served with Rice", image: "plain_rice.jpg" },

        { name: "Sinigang (PORK)", price: 188, category: "Specialties", image: "sinigang_pork.jpg" },
        { name: "Sinigang (Shrimp)", price: 178, category: "Specialties", image: "sinigang_shrimp.jpg" },
        { name: "Paknet (Pakbet w/ Bagnet)", price: 188, category: "Specialties", image: "pakbet_bagnet.jpg" },
        { name: "Buttered Shrimp", price: 108, category: "Specialties", image: "buttered_shrimp.jpg" },
        { name: "Special Bulalo (good for 2-3 Persons)", price: 128, category: "Specialties", image: "bulalo.jpg" },
        { name: "Special Bulalo Buy 1 Take 1 (good for 6-8 Persons)", price: 18, category: "Specialties", image: "bulalo_buy1take1.jpg" }
      ];
      
      for (const product of defaultProducts) {
        await Product.findOneAndUpdate(
          { name: product.name },
          { 
            name: product.name,
            price: product.price,
            category: categoryMap[product.category] || null,
            stock: 100,
            image: product.image || ''
          },
          { upsert: true }
        );
      }
      
      console.log(`Created ${defaultProducts.length} default products.`);
    }
  } catch (error) {
    console.error("Error initializing database:", error);
  }
}   

await initializeDatabase();

app.get('/api/products', async (req, res) => {
  try {
    const products = await Product.find()
      .populate('category', 'name')
      .lean();
    
    const formattedProducts = products.map(product => ({
      id: product._id,
      name: product.name,
      price: product.price,
      category: product.category ? product.category.name : 'Uncategorized',
      stock: product.stock || 0,
      image: product.image || 'default_food.jpg'
    }));
    
    res.json(formattedProducts);
  } catch (error) {
    console.error('Products fetch error:', error);
    res.status(500).json({ 
      error: error.message 
    });
  }
});

app.post('/api/products/:id/image', async (req, res) => {
  try {
    const { id } = req.params;
    const { image } = req.body;
    
    const product = await Product.findByIdAndUpdate(
      id,
      { image },
      { new: true }
    );
    
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    
    res.json({ success: true, product });
  } catch (error) {
    console.error('Product image update error:', error);
    res.status(500).json({ 
      error: error.message 
    });
  }
});

app.get("/admindashboard", verifyToken, async (req, res) => {
  if (req.user.role !== "admin") return res.redirect("/staffdashboard");

  try {
    const totalProducts = await Product.countDocuments();
    const products = await Product.find({}, "stock").lean();
    const totalStocks = products.reduce((sum, p) => sum + (p.stock || 0), 0);
    const totalOrders = await Order.countDocuments();

    res.render("admindashboard", { 
      user: req.user, 
      stats: { totalProducts, totalStocks, totalOrders } 
    });
  } catch (err) {
    console.error("ADMIN DASHBOARD ERROR:", err);
    res.render("admindashboard", { 
      user: req.user, 
      stats: { totalProducts: 0, totalStocks: 0, totalOrders: 0 } 
    });
  }
});

app.get("/admindashboard/Inventory", (req, res) => {
    res.render("Inventory");
});

app.get("/admindashboard/addstaff",(req, res)=>{
  res.render("addstaff");
});

app.get("/admindashboard/settings", (req, res) => {
  res.render("settings");
});
app.get("/staffdashboard", verifyToken, async (req, res, next) => {
  try {
    if (req.user.role !== "staff") return res.redirect("/admindashboard");

    const products = await Product.find().populate("category", "name").lean();

    const categories = [
      ...new Set(products.map(p => (p.category && p.category.name) ? p.category.name : "Uncategorized"))
    ];

    res.render("staffdashboard", {
      user: req.user,
      products,
      categories
    });
  } catch (err) {
    console.error("STAFF DASHBOARD ERROR:", err);
    next(err);
  }
});

app.get("/logout", (req, res) => {
  res.clearCookie("token");
  res.redirect("/login");
});

app.post("/printreceipt", async (req, res, next) => {
  try {
    const { cart, orderType, payment } = req.body;
    if (!cart || !cart.length) return res.status(400).json({ error: "Empty cart" });

    // Create a receipt object
    const receiptData = {
      receiptId: Date.now(),
      cart,
      orderType,
      payment,
      subtotal: cart.reduce((sum, item) => sum + (item.price * item.quantity), 0),
      tax: 0,
      total: cart.reduce((sum, item) => sum + (item.price * item.quantity), 0),
      date: new Date().toLocaleString()
    };
    
    res.json(receiptData);
  } catch (err) {
    next(err);
  }
});

// ==================== USER MANAGEMENT ROUTES ====================

// Get all users with search (admin only)
app.get("/api/users", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const search = req.query.search || "";
    const query = search
      ? { username: { $regex: search, $options: "i" } }
      : {};

    const users = await User.find(query)
      .select("-password") // Exclude password
      .sort({ createdAt: -1 });

    res.json(users);
  } catch (error) {
    console.error("Users fetch error:", error);
    res.status(500).json({ message: error.message });
  }
});

// Get single user (admin only)
app.get("/api/users/:id", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const user = await User.findById(req.params.id).select("-password");
    if (!user) return res.status(404).json({ message: "User not found" });

    res.json(user);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Update user (admin only)
app.put("/api/users/:id", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const { username, password, role } = req.body;
    const updateData = { username, role };

    // If password is provided, hash it
    if (password && password.trim() !== "") {
      updateData.password = bcrypt.hashSync(password, 10);
    }

    // Check if username already exists (excluding current user)
    if (username) {
      const existingUser = await User.findOne({
        username,
        _id: { $ne: req.params.id },
      });
      if (existingUser) {
        return res.status(400).json({ message: "Username already exists" });
      }
    }

    const user = await User.findByIdAndUpdate(req.params.id, updateData, {
      new: true,
    }).select("-password");

    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({
      message: "User updated successfully",
      user,
    });
  } catch (error) {
    console.error("User update error:", error);
    res.status(400).json({ message: error.message });
  }
});

// Update user status (activate/deactivate)
app.put("/api/users/:id/status", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const { status } = req.body;

    if (!["active", "inactive"].includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    ).select("-password");

    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({
      message: `User ${status === "active" ? "activated" : "deactivated"} successfully`,
      user,
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// Delete user (admin only)
app.delete("/api/users/:id", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    // Prevent admin from deleting themselves
    if (req.params.id === req.user.id) {
      return res.status(400).json({ message: "Cannot delete your own account" });
    }

    const user = await User.findByIdAndDelete(req.params.id);

    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({ message: "User deleted successfully" });
  } catch (error) {
    console.error("User delete error:", error);
    res.status(500).json({ message: error.message });
  }
});

// Create new user (admin only - separate from public registration)
app.post("/api/users/create", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Access denied" });
    }

    const { username, password, role } = req.body;

    if (!username || !password) {
      return res
        .status(400)
        .json({ message: "Username and password are required" });
    }

    // Check if user exists
    const existingUser = await User.findOne({ username });
    if (existingUser) {
      return res.status(409).json({ message: "Username already exists" });
    }

    // Hash password
    const hashedPassword = bcrypt.hashSync(password, 10);

    // Create user
    const newUser = new User({
      username,
      password: hashedPassword,
      role: role || "staff",
      status: "active",
    });

    await newUser.save();

    // Don't send password in response
    const userData = newUser.toObject();
    delete userData.password;

    res.status(201).json({
      message: "User created successfully",
      user: userData,
    });
  } catch (error) {
    console.error("User creation error:", error);
    res.status(400).json({ message: error.message });
  }
});

// API route to get orders for admin
app.get("/api/orders", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    const orders = await Order.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    
    res.json(orders);
  } catch (error) {
    console.error("Orders fetch error:", error);
    res.status(500).json({ error: error.message });
  }
});

// Additional API endpoints for admin dashboard

// Get inventory statistics
app.get('/api/inventory/stats', verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    const totalItems = await Product.countDocuments();
    const lowStockThreshold = 10; // You can make this configurable
    const criticalStockThreshold = 5;
    
    const lowStock = await Product.countDocuments({ 
      stock: { $lte: lowStockThreshold, $gt: criticalStockThreshold } 
    });
    
    const outOfStock = await Product.countDocuments({ 
      stock: { $lte: 0 } 
    });
    
    const criticalStock = await Product.countDocuments({ 
      stock: { $lte: criticalStockThreshold, $gt: 0 } 
    });
    
    // Calculate total inventory value
    const products = await Product.find().lean();
    const inventoryValue = products.reduce((sum, product) => {
      // Assuming cost price is 60% of selling price for calculation
      const costPrice = product.price * 0.6;
      return sum + (costPrice * (product.stock || 0));
    }, 0);

    res.json({
      totalItems,
      lowStock,
      outOfStock,
      criticalStock,
      inventoryValue: inventoryValue.toFixed(2)
    });
  } catch (error) {
    console.error('Inventory stats error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get sales data for charts
app.get('/api/sales/data', verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    const { period = 'week' } = req.query;
    let startDate = new Date();

    switch (period) {
      case 'today':
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'yesterday':
        startDate.setDate(startDate.getDate() - 1);
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'week':
        startDate.setDate(startDate.getDate() - 7);
        break;
      case 'month':
        startDate.setMonth(startDate.getMonth() - 1);
        break;
      case 'year':
        startDate.setFullYear(startDate.getFullYear() - 1);
        break;
    }

    const orders = await Order.find({
      createdAt: { $gte: startDate }
    }).lean();

    // Process data for chart
    const salesData = processSalesData(orders, period);
    
    res.json(salesData);
  } catch (error) {
    console.error('Sales data error:', error);
    res.status(500).json({ error: error.message });
  }
});

function processSalesData(orders, period) {
  const result = {
    totalRevenue: 0,
    totalOrders: orders.length,
    dailyBreakdown: [],
    topCategories: [],
    paymentMethods: {},
    orderTypes: {}
  };

  // Calculate totals
  result.totalRevenue = orders.reduce((sum, order) => sum + (order.total || 0), 0);

  // Group by date
  const ordersByDate = {};
  orders.forEach(order => {
    const date = order.createdAt.toISOString().split('T')[0];
    if (!ordersByDate[date]) {
      ordersByDate[date] = {
        revenue: 0,
        count: 0
      };
    }
    ordersByDate[date].revenue += order.total || 0;
    ordersByDate[date].count += 1;
  });

  // Convert to array format
  result.dailyBreakdown = Object.entries(ordersByDate).map(([date, data]) => ({
    date,
    revenue: data.revenue,
    orders: data.count,
    avgOrder: data.count > 0 ? data.revenue / data.count : 0
  })).sort((a, b) => a.date.localeCompare(b.date));

  // Calculate top categories
  const categoryRevenue = {};
  orders.forEach(order => {
    order.items.forEach(item => {
      const category = item.category || 'Uncategorized';
      if (!categoryRevenue[category]) {
        categoryRevenue[category] = 0;
      }
      categoryRevenue[category] += (item.price || 0) * (item.quantity || 1);
    });
  });

  result.topCategories = Object.entries(categoryRevenue)
    .map(([category, revenue]) => ({
      category,
      revenue,
      percentage: result.totalRevenue > 0 ? (revenue / result.totalRevenue * 100).toFixed(2) : 0
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5); // Top 5 categories

  // Calculate payment methods
  const paymentCounts = {};
  orders.forEach(order => {
    const method = order.payment?.method || 'cash';
    paymentCounts[method] = (paymentCounts[method] || 0) + 1;
  });

  result.paymentMethods = Object.entries(paymentCounts).map(([method, count]) => ({
    method,
    count,
    percentage: orders.length > 0 ? (count / orders.length * 100).toFixed(2) : 0
  }));

  // Calculate order types
  const orderTypeCounts = {};
  orders.forEach(order => {
    const type = order.type || 'Dine In';
    orderTypeCounts[type] = (orderTypeCounts[type] || 0) + 1;
  });

  result.orderTypes = Object.entries(orderTypeCounts).map(([type, count]) => ({
    type,
    count,
    percentage: orders.length > 0 ? (count / orders.length * 100).toFixed(2) : 0
  }));

  return result;
}

// Get top selling products
app.get('/api/products/top-selling', verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    // This would require more complex aggregation to track product sales
    // For now, return products sorted by stock changes or a simple count
    
    const products = await Product.find()
      .sort({ stock: 1 }) // Sort by low stock first
      .limit(10)
      .lean();

    const topSelling = products.map(product => ({
      id: product._id,
      name: product.name,
      stock: product.stock || 0,
      status: getStockStatus(product.stock || 0),
      price: product.price
    }));

    res.json(topSelling);
  } catch (error) {
    console.error('Top selling products error:', error);
    res.status(500).json({ error: error.message });
  }
});

function getStockStatus(stock) {
  if (stock <= 0) return 'Out of Stock';
  if (stock <= 5) return 'Critical';
  if (stock <= 10) return 'Low';
  return 'Sufficient';
}

// Update product stock
app.put('/api/products/:id/stock', verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    const { id } = req.params;
    const { stock } = req.body;

    if (stock === undefined || stock < 0) {
      return res.status(400).json({ error: 'Valid stock amount is required' });
    }

    const product = await Product.findByIdAndUpdate(
      id,
      { stock },
      { new: true }
    );

    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }

    res.json({ 
      success: true, 
      product,
      status: getStockStatus(stock)
    });
  } catch (error) {
    console.error('Stock update error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Bulk update stock (for restocking)
app.post('/api/products/bulk-stock', verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    const { updates } = req.body; // Array of { productId, quantity }

    if (!Array.isArray(updates) || updates.length === 0) {
      return res.status(400).json({ error: 'Updates array is required' });
    }

    const results = [];
    
    for (const update of updates) {
      try {
        const product = await Product.findById(update.productId);
        if (product) {
          const newStock = (product.stock || 0) + (update.quantity || 0);
          await Product.findByIdAndUpdate(update.productId, { stock: newStock });
          results.push({
            productId: update.productId,
            name: product.name,
            oldStock: product.stock || 0,
            newStock,
            status: getStockStatus(newStock)
          });
        }
      } catch (err) {
        console.error(`Error updating product ${update.productId}:`, err);
      }
    }

    res.json({ 
      success: true, 
      message: `${results.length} products updated successfully`,
      results 
    });
  } catch (error) {
    console.error('Bulk stock update error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get system settings
app.get('/api/settings', verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    // In a real app, you'd store settings in a database
    // For now, return default settings
    const defaultSettings = {
      businessName: "Gray Countryside Cafe",
      businessAddress: "123 Countryside Road, Gray City",
      businessContact: "(123) 456-7890",
      businessHours: "8:00 AM - 10:00 PM",
      taxRate: 10,
      currency: "₱",
      autoLogout: 30,
      lowStockThreshold: 10,
      criticalStockThreshold: 5,
      receiptFooter: "Thank you for your order! Please come again."
    };

    res.json(defaultSettings);
  } catch (error) {
    console.error('Settings fetch error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Update system settings
app.post('/api/settings', verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: "Access denied" });
    }

    const settings = req.body;
    
    // In a real app, save to database
    // For now, just return success
    
    res.json({ 
      success: true, 
      message: "Settings saved successfully",
      settings 
    });
  } catch (error) {
    console.error('Settings save error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.use((req, res, next) => {
  res.status(404).send("Page not found");
});

app.use((err, req, res, next) => {
  console.error("GLOBAL ERROR:", err);
  res.status(500).json({ status: "error", message: err.message });
});

const PORT = process.env.PORT || 5050;
app.listen(PORT, () => console.log(`Server is running at http://localhost:${PORT}`));