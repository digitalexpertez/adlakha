require("dotenv").config();

const express = require("express");
const path = require("node:path");
const { MongoClient } = require("mongodb");

const app = express();
const port = Number(process.env.PORT) || 3000;
const textField = process.env.REVIEW_TEXT_FIELD || "review";
const collectionName = process.env.MONGO_COLLECTION_1 || "reviews";

let mongoClient;
let mongoClientPromise;

async function getDatabase() {
  if (!process.env.MONGODB_URI) {
    const error = new Error(
      "MongoDB is not configured. Add MONGODB_URI to your .env file.",
    );
    error.status = 503;
    throw error;
  }

  if (!mongoClientPromise) {
    mongoClient = new MongoClient(process.env.MONGODB_URI);
    mongoClientPromise = mongoClient.connect().catch((error) => {
      mongoClient = undefined;
      mongoClientPromise = undefined;
      throw error;
    });
  }

  await mongoClientPromise;
  return mongoClient.db(process.env.MONGO_DB_NAME || undefined);
}

const liveServerOrigins = new Set([
  "http://localhost:5500",
  "http://127.0.0.1:5500",
]);

app.use("/api", (request, response, next) => {
  const origin = request.get("Origin");
  if (liveServerOrigins.has(origin)) {
    response.set("Access-Control-Allow-Origin", origin);
    response.set("Vary", "Origin");
    response.set("Access-Control-Allow-Methods", "GET, OPTIONS");
    response.set("Access-Control-Allow-Headers", "Accept");
  }

  if (request.method === "OPTIONS") return response.sendStatus(204);
  return next();
});

app.use("/assets", express.static(path.join(__dirname, "assets")));

app.get("/api/review-config", (_request, response) => {
  response.json({
    googleReviewUrl: process.env.GOOGLE_REVIEW_URL || "",
    business: {
      name: process.env.BUSINESS_NAME || "Sunshine Banquet Hall",
      alternateName:
        process.env.BUSINESS_ALTERNATE_NAME || "Sunshine Hotel & Banquet Hall",
      category: process.env.BUSINESS_CATEGORY || "Banquet Hall",
      type:
        process.env.BUSINESS_TYPE || "Weddings, parties and functions",
      city: process.env.BUSINESS_CITY || "Rajkot",
      state: process.env.BUSINESS_STATE || "Gujarat",
      country: process.env.BUSINESS_COUNTRY || "India",
      pinCode: process.env.BUSINESS_PIN_CODE || "360001",
      address:
        process.env.BUSINESS_ADDRESS ||
        "Bus Stand, Dhebar Road, near Kanak Road, Karanpara",
      floor: process.env.BUSINESS_FLOOR || "4th Floor, Lift No. 3",
      rating: process.env.BUSINESS_RATING || "5.0",
      reviewCount: process.env.BUSINESS_REVIEW_COUNT || "3",
    },
  });
});

app.get("/api/review-keywords", (request, response) => {
  const banquetHallKeywords = [
    "Venue Ambience",
    "Event Setup",
    "Food & Catering",
    "Staff Service",
    "Value for Money",
    "Parking Access",
    "Cleanliness",
    "Event Coordination",
  ];
  const keywordsByRating = {
    1: banquetHallKeywords,
    2: banquetHallKeywords,
    3: banquetHallKeywords,
    4: banquetHallKeywords,
    5: banquetHallKeywords,
  };
  const rating = Number(request.query.rating);
  const labels =
    keywordsByRating[rating] || Object.values(keywordsByRating).flat();

  response.json({
    keywords: labels.map((label) => ({
      label,
      category: `${rating || "All"}-star feedback`,
    })),
  });
});

app.get("/api/reviews", async (_request, response) => {
  try {
    const db = await getDatabase();
    const collection = db.collection(collectionName);
    const documents = await collection.find({}).limit(1000).toArray();
    const fieldCandidates = [
      textField,
      "review",
      "reviewText",
      "text",
      "content",
      "comment",
      "body",
    ];
    const matchingReviews = documents
      .map((document) => {
        if (typeof document === "string") return document;
        for (const field of fieldCandidates) {
          if (typeof document[field] === "string" && document[field].trim()) {
            return document[field].trim();
          }
        }
        return "";
      })
      .filter(Boolean);

    // Shuffle matching reviews so the regenerate button can show different ideas.
    for (let index = matchingReviews.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [matchingReviews[index], matchingReviews[swapIndex]] = [
        matchingReviews[swapIndex],
        matchingReviews[index],
      ];
    }

    return response.json({ reviews: matchingReviews.slice(0, 3) });
  } catch (error) {
    console.error("Could not load review suggestions:", error.message);
    return response.status(error.status || 500).json({
      error:
        error.status === 503
          ? error.message
          : "Could not read the review collection. Check the MongoDB URI, database, and MONGO_COLLECTION_1.",
    });
  }
});

app.get("/", (_request, response) => {
  response.sendFile(path.join(__dirname, "review-suggestions.html"));
});

app.listen(port, () => {
  console.log(
    `Sunshine Banquet Hall review page is running at http://localhost:${port}`,
  );
});

async function closeMongoConnection() {
  if (mongoClient) await mongoClient.close();
}

process.on("SIGINT", closeMongoConnection);
process.on("SIGTERM", closeMongoConnection);
