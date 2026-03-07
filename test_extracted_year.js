import { extractGlobalIntent } from './src/services/ai_intentServices.js';
import dotenv from 'dotenv';
dotenv.config();

async function testExtraction() {
    const query = "13-2025 followups";
    console.log(`\nTesting Query: "${query}"`);
    const intent = await extractGlobalIntent(query);
    console.log("Extracted Intent:", JSON.stringify(intent, null, 2));
}

testExtraction().catch(console.error);
