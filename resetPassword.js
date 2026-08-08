import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";

dotenv.config();

const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.error("❌ MONGO_URI is not set in environment variables.");
  process.exit(1);
}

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

async function resetPassword() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("✅ Connected to MongoDB");

    const email = "riddhi@inquisitivedigital.com";
    const newPlainPassword = "Riddhi@12345"; // change this to whatever new password you want

    const existingUser = await User.findOne({ email });

    if (!existingUser) {
      console.log("⚠️  No user found with that email. Nothing to update.");
      process.exit(0);
    }

    const saltRounds = 12;
    const hashedPassword = await bcrypt.hash(newPlainPassword, saltRounds);

    existingUser.password = hashedPassword;
    existingUser.passwordChangedAt = new Date();
    await existingUser.save();

    console.log("🎉 Password updated successfully!");
    console.log({
      _id: existingUser._id,
      name: existingUser.name,
      email: existingUser.email,
      role: existingUser.role,
    });
  } catch (err) {
    console.error("❌ Error updating password:", err);
  } finally {
    await mongoose.disconnect();
    console.log("🔌 Disconnected from MongoDB");
  }
}

resetPassword();