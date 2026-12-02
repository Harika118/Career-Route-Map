const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { GoogleGenAI } = require("@google/genai");
const path = require("path");

function cleanRoadmapText(text) {
    if (!text) return "";

    return String(text)
        .replace(/```json/g, "")
        .replace(/```/g, "")
        .trim();
}

require("dotenv").config({ override: true });

const db = require("./database/database");

const app = express();

const PORT = process.env.PORT || 5000;

const JWT_SECRET =
    process.env.JWT_SECRET || "career_route_map_secret_2026";

// =====================================================
// GEMINI AI
// =====================================================

console.log(
    "GEMINI API KEY CONFIGURED:",
    Boolean(process.env.GEMINI_API_KEY)
);

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
});

// =====================================================
// MIDDLEWARE
// =====================================================

app.use(cors());

app.use(express.json());

app.use(express.urlencoded({
    extended: true
}));

// =====================================================
// FRONTEND
// =====================================================

app.use(
    "/frontend",
    express.static(
        path.join(__dirname, "..", "frontend")
    )
);

// =====================================================
// HOME
// =====================================================

app.get("/", (req, res) => {

    res.json({
        success: true,
        message: "Career Route Map backend is running"
    });

});

// =====================================================
// REGISTER
// =====================================================

app.post("/api/auth/register", async (req, res) => {

    try {

        const {
            fullName,
            email,
            password,
            education,
            field,
            experience,
            careerGoal,
            skills,
            interests,
            careerPreference
        } = req.body;

        if (
            !fullName ||
            !email ||
            !password ||
            !education ||
            !field ||
            !experience ||
            !skills ||
            !interests ||
            !careerPreference
        ) {

            return res.status(400).json({
                success: false,
                message: "Please fill all required fields."
            });

        }

        const existingUser = db
            .prepare(
                "SELECT id FROM users WHERE email = ?"
            )
            .get(email);

        if (existingUser) {

            return res.status(409).json({
                success: false,
                message:
                    "An account with this email already exists."
            });

        }

        const hashedPassword =
            await bcrypt.hash(password, 10);

        const insertUser = db.prepare(`

            INSERT INTO users (
                full_name,
                email,
                password,
                education,
                field_of_study,
                experience_level,
                career_goal,
                skills,
                interests,
                career_preference
            )

            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)

        `);

        const result = insertUser.run(
            fullName,
            email,
            hashedPassword,
            education,
            field,
            experience,
            careerGoal || "",
            skills,
            interests,
            careerPreference
        );

        return res.status(201).json({

            success: true,

            message:
                "Career profile created successfully.",

            userId:
                result.lastInsertRowid

        });

    }

    catch (error) {

        console.error(
            "REGISTRATION ERROR:",
            error
        );

        return res.status(500).json({

            success: false,

            message: error.message

        });

    }

});

// =====================================================
// LOGIN
// =====================================================

app.post("/api/auth/login", async (req, res) => {

    try {

        const {
            email,
            password
        } = req.body;

        if (!email || !password) {

            return res.status(400).json({

                success: false,

                message:
                    "Email and password are required."

            });

        }

        const user = db
            .prepare(`
                SELECT *
                FROM users
                WHERE email = ?
            `)
            .get(email);

        if (!user) {

            return res.status(401).json({

                success: false,

                message:
                    "Invalid email or password."

            });

        }

        const passwordMatch =
            await bcrypt.compare(
                password,
                user.password
            );

        if (!passwordMatch) {

            return res.status(401).json({

                success: false,

                message:
                    "Invalid email or password."

            });

        }

        const token = jwt.sign(

            {
                userId: user.id,
                email: user.email
            },

            JWT_SECRET,

            {
                expiresIn: "7d"
            }

        );

        return res.status(200).json({

            success: true,

            message:
                "Login successful.",

            token,

            user: {

                id: user.id,

                fullName:
                    user.full_name,

                email:
                    user.email,

                education:
                    user.education,

                field:
                    user.field_of_study,

                experience:
                    user.experience_level,

                careerGoal:
                    user.career_goal,

                skills:
                    user.skills,

                interests:
                    user.interests,

                careerPreference:
                    user.career_preference

            }

        });

    }

    catch (error) {

        console.error(
            "LOGIN ERROR:",
            error
        );

        return res.status(500).json({

            success: false,

            message:
                error.message

        });

    }

});

// =====================================================
// AI — GENERATE PERSONALIZED ASSESSMENT
// =====================================================

app.post(
    "/api/ai/generate-assessment",
    async (req, res) => {

        try {

            const {
                education,
                field,
                experience,
                careerGoal,
                skills,
                interests,
                careerPreference
            } = req.body;

            if (
                !education ||
                !field ||
                !skills ||
                !interests
            ) {

                return res.status(400).json({

                    success: false,

                    message:
                        "Complete profile information is required."

                });

            }

            const prompt = `

You are an expert adaptive career assessment designer.

Create a personalized assessment for this specific student.

STUDENT PROFILE

Education:
${education}

Branch / Field:
${field}

Experience:
${experience || "Not specified"}

Current Skills:
${skills}

Interests:
${interests}

Career Goal:
${careerGoal || "Not specified"}

Career Preference:
${careerPreference || "Not specified"}

IMPORTANT:

This must NOT be a generic assessment.

Every question must be relevant to the student's
education, branch, skills and interests.

The questions should help determine which career
paths are most suitable for this student.

Generate EXACTLY 15 questions.

Cover:

- Technical interests
- Current skill confidence
- Problem solving
- Relevant subjects
- Work preferences
- Career motivation
- Strengths
- Learning preferences
- Career direction

Use these question types:

single_choice
multiple_choice
rating

For rating questions use a 1-5 scale.

For multiple_choice questions allow multiple answers.

Avoid duplicate questions.

Return ONLY valid JSON.

Use exactly this structure:

{
    "assessmentTitle": "",
    "instructions": "",
    "questions": [
        {
            "id": 1,
            "question": "",
            "type": "single_choice",
            "options": []
        }
    ]
}

The questions array MUST contain exactly 15 questions.

`;

            const result = await ai.models.generateContent({
                model: "gemini-3.1-flash-lite",
                contents: prompt
            });

            const aiText = result.text;

            let assessment;

            try {

                assessment =
                    JSON.parse(aiText);

            }

            catch (error) {

                console.error(
                    "INVALID AI ASSESSMENT:",
                    aiText
                );

                return res.status(500).json({

                    success: false,

                    message:
                        "AI returned invalid assessment data."

                });

            }

            return res.status(200).json({

                success: true,

                assessment

            });

        }

        catch (error) {

            console.error(
                "AI ASSESSMENT ERROR:",
                error
            );

            return res.status(500).json({

                success: false,

                message:
                    error.message

            });

        }

    }
);

// =====================================================
// AI — GENERATE CAREER RECOMMENDATIONS
// =====================================================

app.post(
    "/api/ai/recommendations",
    async (req, res) => {

        try {

            const {
                education,
                field,
                experience,
                careerGoal,
                skills,
                interests,
                careerPreference,
                assessment,
                answers
            } = req.body;

            if (
                !education ||
                !field ||
                !skills ||
                !interests
            ) {

                return res.status(400).json({

                    success: false,

                    message:
                        "Complete profile information is required."

                });

            }

            const prompt = `

You are an expert AI career recommendation system.

Analyze this student's complete profile AND
personalized assessment answers.

EDUCATION:
${education}

BRANCH:
${field}

EXPERIENCE:
${experience || "Not specified"}

CAREER GOAL:
${careerGoal || "Not specified"}

CURRENT SKILLS:
${skills}

INTERESTS:
${interests}

CAREER PREFERENCE:
${careerPreference || "Not specified"}

ASSESSMENT:
${JSON.stringify(assessment || {})}

STUDENT ANSWERS:
${JSON.stringify(answers || {})}

Generate EXACTLY 4 career paths.

Rank them from highest suitability to lowest suitability.

The recommendation must consider:

- Education
- Branch
- Skills
- Interests
- Assessment answers
- Strengths
- Career goal
- Experience
- Career preference

Do NOT simply recommend popular careers.

Each path must explain why it matches this
specific student.

For every career provide:

- Career title
- Match percentage
- Reason
- Required skills
- Missing skills
- Learning plan
- Roadmap
- Projects
- Job roles
- Growth potential

Return ONLY valid JSON.

Use exactly:

{
    "careerPaths": [
        {
            "title": "",
            "matchPercentage": 0,
            "reason": "",
            "requiredSkills": [],
            "missingSkills": [],
            "learningPlan": [],
            "roadmap": [],
            "projects": [],
            "jobRoles": [],
            "growthPotential": ""
        }
    ]
}

`;

            const result = await ai.models.generateContent({
                model: "gemini-3.1-flash-lite",
                contents: prompt
            });

            const aiText = result.text;

            let recommendations;

            try {

                recommendations =
                    JSON.parse(aiText);

            }

            catch (error) {

                console.error(
                    "INVALID AI RECOMMENDATIONS:",
                    aiText
                );

                return res.status(500).json({

                    success: false,

                    message:
                        "AI returned invalid recommendation data."

                });

            }

            return res.status(200).json({

                success: true,

                recommendations

            });

        }

        catch (error) {

            console.error(
                "AI RECOMMENDATION ERROR:",
                error
            );

            return res.status(500).json({

                success: false,

                message:
                    error.message

            });

        }

    }
);

// ================= ADVANCED ROADMAP SYSTEM =================

function authenticateToken(req, res, next) {

    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(" ")[1];

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Authentication token required"
        });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {

        if (err) {
            return res.status(403).json({
                success: false,
                message: "Invalid or expired token"
            });
        }

        req.user = user;
        next();
    });
}

// =====================================================
// CAREER ROADMAP DATABASE
// MULTIPLE CAREERS + INDEPENDENT PROGRESS
// =====================================================

db.exec(`
CREATE TABLE IF NOT EXISTS career_selections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    career_title TEXT NOT NULL,
    match_percentage REAL DEFAULT 0,
    recommendation_json TEXT,
    selected_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS roadmap_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    phase TEXT,
    task_title TEXT NOT NULL,
    task_description TEXT,
    priority TEXT DEFAULT 'medium',
    completed INTEGER DEFAULT 0,
    completed_at TEXT
);

CREATE TABLE IF NOT EXISTS user_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    total_tasks INTEGER DEFAULT 0,
    completed_tasks INTEGER DEFAULT 0,
    progress_percentage REAL DEFAULT 0,
    readiness_score REAL DEFAULT 0,
    last_activity TEXT
);

CREATE TABLE IF NOT EXISTS career_paths (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    career_title TEXT NOT NULL,
    match_percentage REAL DEFAULT 0,
    recommendation_json TEXT,
    selection_key TEXT,
    legacy_selection_id INTEGER UNIQUE,
    selected_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, selection_key)
);
`);

// Add career_id to existing roadmap_tasks table safely
const roadmapColumns = db.prepare(
    "PRAGMA table_info(roadmap_tasks)"
).all();

if (!roadmapColumns.some(column => column.name === "career_id")) {
    db.exec(`
        ALTER TABLE roadmap_tasks
        ADD COLUMN career_id INTEGER
    `);
}

// =====================================================
// MIGRATE OLD CAREER SELECTIONS WITHOUT DELETING DATA
// =====================================================

const oldSelections = db.prepare(`
    SELECT *
    FROM career_selections
`).all();

const findLegacyPath = db.prepare(`
    SELECT id
    FROM career_paths
    WHERE legacy_selection_id = ?
`);

const insertLegacyPath = db.prepare(`
    INSERT INTO career_paths
    (
        user_id,
        career_title,
        match_percentage,
        recommendation_json,
        selection_key,
        legacy_selection_id
    )
    VALUES (?, ?, ?, ?, ?, ?)
`);

for (const oldCareer of oldSelections) {
    let legacyPath = findLegacyPath.get(oldCareer.id);

    if (!legacyPath) {
        const result = insertLegacyPath.run(
            oldCareer.user_id,
            oldCareer.career_title,
            oldCareer.match_percentage || 0,
            oldCareer.recommendation_json || null,
            `legacy-${oldCareer.id}`,
            oldCareer.id
        );

        legacyPath = { id: Number(result.lastInsertRowid) };
    }

    db.prepare(`
        UPDATE roadmap_tasks
        SET career_id = ?
        WHERE user_id = ?
        AND career_id IS NULL
    `).run(legacyPath.id, oldCareer.user_id);
}

// Preserve any old tasks that have no matching career selection
const usersWithUnassignedTasks = db.prepare(`
    SELECT DISTINCT user_id
    FROM roadmap_tasks
    WHERE career_id IS NULL
`).all();

for (const row of usersWithUnassignedTasks) {
    const selectionKey = `legacy-unassigned-${row.user_id}`;

    let legacyPath = db.prepare(`
        SELECT id
        FROM career_paths
        WHERE user_id = ? AND selection_key = ?
    `).get(row.user_id, selectionKey);

    if (!legacyPath) {
        const result = db.prepare(`
            INSERT INTO career_paths
            (
                user_id,
                career_title,
                match_percentage,
                selection_key
            )
            VALUES (?, ?, 0, ?)
        `).run(
            row.user_id,
            "Previous Career Roadmap",
            selectionKey
        );

        legacyPath = { id: Number(result.lastInsertRowid) };
    }

    db.prepare(`
        UPDATE roadmap_tasks
        SET career_id = ?
        WHERE user_id = ?
        AND career_id IS NULL
    `).run(legacyPath.id, row.user_id);
}

// =====================================================
// CALCULATE PROGRESS
// If careerId is supplied, calculate only that career.
// =====================================================

function updateProgress(userId, careerId = null) {

    let result;
    let career;

    if (careerId !== null) {
        result = db.prepare(`
            SELECT
                COUNT(*) AS total,
                COALESCE(SUM(
                    CASE WHEN completed = 1 THEN 1 ELSE 0 END
                ), 0) AS completed
            FROM roadmap_tasks
            WHERE user_id = ? AND career_id = ?
        `).get(userId, careerId);

        career = db.prepare(`
            SELECT match_percentage
            FROM career_paths
            WHERE user_id = ? AND id = ?
        `).get(userId, careerId);

        if (!career) {
            throw new Error("Career roadmap not found");
        }

    } else {
        result = db.prepare(`
            SELECT
                COUNT(*) AS total,
                COALESCE(SUM(
                    CASE WHEN completed = 1 THEN 1 ELSE 0 END
                ), 0) AS completed
            FROM roadmap_tasks
            WHERE user_id = ?
        `).get(userId);

        career = db.prepare(`
            SELECT match_percentage
            FROM career_paths
            WHERE user_id = ?
            ORDER BY selected_at DESC
            LIMIT 1
        `).get(userId);
    }

    const total = Number(result.total || 0);
    const completed = Number(result.completed || 0);

    const progressPercentage = total > 0
        ? Math.round((completed / total) * 100)
        : 0;

    const matchPercentage = Number(
        career?.match_percentage || 0
    );

    const readinessScore = Math.round(
        (progressPercentage * 0.75) +
        (matchPercentage * 0.25)
    );

    // Keep the old overall progress table for compatibility
    if (careerId === null) {
        db.prepare(`
            INSERT INTO user_progress
            (
                user_id,
                total_tasks,
                completed_tasks,
                progress_percentage,
                readiness_score,
                last_activity
            )
            VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id)
            DO UPDATE SET
                total_tasks = excluded.total_tasks,
                completed_tasks = excluded.completed_tasks,
                progress_percentage = excluded.progress_percentage,
                readiness_score = excluded.readiness_score
        `).run(
            userId,
            total,
            completed,
            progressPercentage,
            readinessScore
        );
    }

    return {
        totalTasks: total,
        completedTasks: completed,
        progressPercentage,
        readinessScore
    };
}

function getProgress(userId) {

    const result = db.prepare(`
        SELECT
            COUNT(*) AS total,
            COALESCE(
                SUM(
                    CASE
                        WHEN completed = 1 THEN 1
                        ELSE 0
                    END
                ),
                0
            ) AS completed
        FROM roadmap_tasks
        WHERE user_id = ?
    `).get(userId);

    const totalTasks = Number(result.total || 0);
    const completedTasks = Number(result.completed || 0);

    const progressPercentage =
        totalTasks > 0
            ? Math.round(
                (completedTasks / totalTasks) * 100
            )
            : 0;

    const career = db.prepare(`
        SELECT match_percentage
        FROM career_selections
        WHERE user_id = ?
    `).get(userId);

    const matchPercentage =
        Number(career?.match_percentage || 0);

    const readinessScore = Math.round(
        (progressPercentage * 0.75) +
        (matchPercentage * 0.25)
    );

    return {
        totalTasks,
        completedTasks,
        progressPercentage,
        readinessScore
    };
}

// =====================================================
// SELECT CAREER - SUPPORT MULTIPLE INDEPENDENT CAREERS
// =====================================================

app.post("/api/career/select", authenticateToken, (req, res) => {
    try {
        const userId = req.user.userId;
        const career = req.body.career;
        const selectionKey = String(
            req.body.selectionKey || `${Date.now()}-${Math.random()}`
        );

        if (!career) {
            return res.status(400).json({
                success: false,
                message: "Career data required"
            });
        }

        const title =
            career.title ||
            career.careerTitle ||
            career.name ||
            "Selected Career";

        const match = Number(
            career.matchPercentage ||
            career.match_percentage ||
            career.match ||
            0
        );

        // Avoid creating duplicate roadmaps when the same card
        // is selected again from the same recommendation batch.
        const existing = db.prepare(`
            SELECT id
            FROM career_paths
            WHERE user_id = ? AND selection_key = ?
        `).get(userId, selectionKey);

        if (existing) {
            return res.json({
                success: true,
                message: "Career already selected",
                careerId: existing.id,
                career: {
                    title,
                    matchPercentage: match
                },
                progress: updateProgress(userId, existing.id)
            });
        }

        let roadmap = Array.isArray(career.roadmap)
            ? career.roadmap
            : Array.isArray(career.learningPlan)
                ? career.learningPlan
                : [];

        roadmap = roadmap
            .map(item => {
                if (typeof item === "string") {
                    return {
                        title: cleanRoadmapText(item),
                        description: "Complete this learning milestone."
                    };
                }

                if (item && typeof item === "object") {
                    return {
                        title: cleanRoadmapText(
                            item.title ||
                            item.task ||
                            item.name ||
                            ""
                        ),
                        description: cleanRoadmapText(
                            item.description ||
                            item.details ||
                            ""
                        )
                    };
                }

                return null;
            })
            .filter(item =>
                item &&
                item.title &&
                item.title.length > 2
            );

        const createCareer = db.transaction(() => {

            const careerResult = db.prepare(`
                INSERT INTO career_paths
                (
                    user_id,
                    career_title,
                    match_percentage,
                    recommendation_json,
                    selection_key
                )
                VALUES (?, ?, ?, ?, ?)
            `).run(
                userId,
                title,
                match,
                JSON.stringify(career),
                selectionKey
            );

            const careerId = Number(careerResult.lastInsertRowid);

            const insertTask = db.prepare(`
                INSERT INTO roadmap_tasks
                (
                    user_id,
                    career_id,
                    phase,
                    task_title,
                    task_description,
                    priority
                )
                VALUES (?, ?, ?, ?, ?, ?)
            `);

            for (const item of roadmap) {
                insertTask.run(
                    userId,
                    careerId,
                    "Career Roadmap",
                    item.title,
                    item.description,
                    "medium"
                );
            }

            return careerId;
        });

        const careerId = createCareer();
        const progress = updateProgress(userId, careerId);

        return res.json({
            success: true,
            message: "Career roadmap created successfully",
            careerId,
            career: {
                title,
                matchPercentage: match
            },
            progress
        });

    } catch (error) {
        console.error("Career selection error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to create roadmap",
            error: error.message
        });
    }
});

// =====================================================
// UPDATE TASK PROGRESS FOR ONE CAREER
// =====================================================

app.post("/api/progress/update", authenticateToken, (req, res) => {
    try {
        const userId = req.user.userId;
        const taskId = Number(req.body.taskId);
        const completed = req.body.completed === true;

        if (!taskId) {
            return res.status(400).json({
                success: false,
                message: "Valid task ID required"
            });
        }

        // Find the task belonging to this user
        const task = db.prepare(`
            SELECT id, career_id
            FROM roadmap_tasks
            WHERE id = ? AND user_id = ?
        `).get(taskId, userId);

        if (!task || !task.career_id) {
            return res.status(404).json({
                success: false,
                message: "Task not found"
            });
        }

        const careerId = Number(
            req.body.careerId || task.career_id
        );

        if (careerId !== Number(task.career_id)) {
            return res.status(403).json({
                success: false,
                message: "This task belongs to another career"
            });
        }

        db.prepare(`
            UPDATE roadmap_tasks
            SET
                completed = ?,
                completed_at = CASE
                    WHEN ? = 1 THEN CURRENT_TIMESTAMP
                    ELSE NULL
                END
            WHERE id = ?
            AND user_id = ?
            AND career_id = ?
        `).run(
            completed ? 1 : 0,
            completed ? 1 : 0,
            taskId,
            userId,
            careerId
        );

        const progress = updateProgress(userId, careerId);

        res.json({
            success: true,
            message: "Task progress updated",
            careerId,
            progress
        });

    } catch (error) {
        console.error("Progress update error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to update progress"
        });
    }
});


// ADVANCED DASHBOARD API

// =====================================================
// GET SELECTED CAREER ROADMAP
// =====================================================
app.get("/api/roadmap", authenticateToken, (req, res) => {
    try {
        const userId = req.user.userId;

        // Get the latest selected career for this user
        const career = db.prepare(`
            SELECT
                id,
                career_title,
                match_percentage,
                selected_at
            FROM career_paths
            WHERE user_id = ?
            ORDER BY selected_at DESC, id DESC
            LIMIT 1
        `).get(userId);

        if (!career) {
    return res.json({
        success: true,
        selected: false,
        tasks: [],
        career: null,
        progress: updateProgress(userId)
    });
}

        // Fetch only tasks belonging to this career
        const tasks = db.prepare(`
            SELECT
                id,
                phase,
                task_title AS title,
                task_description AS description,
                priority,
                completed,
                completed_at AS completedAt
            FROM roadmap_tasks
            WHERE user_id = ?
              AND career_id = ?
            ORDER BY id ASC
        `).all(userId, career.id);

        // Calculate progress independently for this career
        const progress = updateProgress(userId, career.id);

        return res.json({
            success: true,
            selected: true,

            career: {
                id: career.id,
                title: career.career_title,
                matchPercentage: career.match_percentage
            },

            progress,
            tasks
        });

    } catch (error) {
        console.error("Roadmap fetch error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to load roadmap"
        });
    }
});


console.log("Advanced Career Route Map system ready.");


// =====================================================
// 404 - MUST BE LAST
// =====================================================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API route not found."
    });
});

// =====================================================
// START SERVER
// =====================================================

app.listen(
    PORT,
    "0.0.0.0",
    () => {

        console.log(
            "========================================"
        );

        console.log(
            `Career Route Map server running on http://localhost:${PORT}`
        );

        console.log(
            "AI dynamic assessment system ready."
        );

        console.log(
            "AI career recommendation system ready."
        );

        console.log(
            "========================================"
        );

    }
);
