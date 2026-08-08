import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";

dotenv.config();

const MONGO_URI =
  process.env.MONGO_URI ||
  "mongodb+srv://InquisitiveAnuj:Inquisitive07Anuj@cluster0.ffoew59.mongodb.net/Inquisitive_jira?retryWrites=true&w=majority";

const userSchema = new mongoose.Schema(
  {
    name: String,
    email: String,
    password: String,
    avatarUrl: { type: String, default: null },
    bio: { type: String, default: "" },
    role: { type: String, default: "employee" },
    workspaceId: mongoose.Schema.Types.ObjectId,
    isActive: { type: Boolean, default: true },
    passwordChangedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const User = mongoose.model("User", userSchema);

async function seedUser() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("✅ Connected to MongoDB");

    const existingUser = await User.findOne({
      email: "riddhi@inquisitivedigital.com",
    });
    if (existingUser) {
      console.log(
        "⚠️  User with email riddhi@inquisitivedigital.com already exists. Aborting."
      );
      process.exit(0);
    }

    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash("Riddhi@12345", saltRounds);

    const newUser = await User.create({
      name: "Riddhi Mehta",
      email: "riddhi@inquisitivedigital.com",
      password: hashedPassword,
      avatarUrl: null,
      bio: "",
      role: "admin",
      workspaceId: new mongoose.Types.ObjectId("6a212532a9bdb523037ce85a"),
      isActive: true,
      passwordChangedAt: null,
    });

    console.log("🎉 User seeded successfully!");
    console.log({
      _id: newUser._id,
      name: newUser.name,
      email: newUser.email,
      role: newUser.role,
      workspaceId: newUser.workspaceId,
      isActive: newUser.isActive,
    });
  } catch (err) {
    console.error("❌ Error seeding user:", err);
  } finally {
    await mongoose.disconnect();
    console.log("🔌 Disconnected from MongoDB");
  }
}

seedUser();
