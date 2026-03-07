import { smartSearchServices } from "../services/smartSearchServices.js";

export const searchUserInput = async (req, res) => {
  console.log("search_controller req.body:", req.body);
  const { userInput } = req.body;

  if (!userInput || typeof userInput !== "string" || !userInput.trim()) {
    return res.status(400).json({ message: "userInput is required and must be a non-empty string." });
  }

  try {
    const results = await smartSearchServices(userInput.trim());

    return res.status(200).json({
      message: "Search completed",
      results
    });
  } catch (error) {
    console.error("search_controller error:", error.message);
    return res.status(500).json({
      message: "Internal server error. Search failed.",
      error: error.message
    });
  }
};
