import express from 'express'
import cors from 'cors'
import healthRoutes from './src/routes/healthCheck_routes.js'
import { searchUserInput } from './src/controllers/search_controller.js'


// CREATES AN EXPRESS APP
const app = express()

// CORS ALLOWS FRONTEND TO TALK TO BACKEND
app.use(cors())

// PARSE INCOMING JSON
app.use(express.json())

app.use('/api', searchUserInput)

export default app 