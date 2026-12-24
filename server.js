
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const mysql = require("mysql2/promise");

const app = express();

app.use(cors());
app.use(express.json());


// ==========================================
// MYSQL CONNECTION
// ==========================================

const pool = mysql.createPool({

    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10

});


// ==========================================
// ROLE MIDDLEWARE
// ==========================================

function requireRole(role) {

    return async function(req, res, next) {

        const userId = req.headers["user-id"];

        if (!userId) {

            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });

        }

        try {

            const [rows] = await pool.execute(
                `SELECT role
                 FROM users
                 WHERE user_id = ?`,
                [userId]
            );

            if (rows.length === 0) {

                return res.status(401).json({
                    success: false,
                    message: "User not found"
                });

            }

            if (rows[0].role !== role) {

                return res.status(403).json({
                    success: false,
                    message: "Access denied"
                });

            }

            next();

        } catch (error) {

            console.log(
                "Role verification error:",
                error.message
            );

            res.status(500).json({
                success: false,
                message: "Authentication error"
            });

        }

    };

}


// ==========================================
// HOME ROUTE
// ==========================================

app.get("/", (req, res) => {

    res.send(
        "Hello! Hostel Outing Management System"
    );

});


// ==========================================
// TEST API
// ==========================================

app.post("/test", (req, res) => {

    console.log(req.body);

    res.send(
        "Data received successfully"
    );

});


// ==========================================
// LOGIN
// ==========================================

app.post("/login", async (req, res) => {

    const email = req.body.email;
    const password = req.body.password;

    try {

        const [rows] = await pool.execute(
            "SELECT * FROM users WHERE email = ? AND password = ?",
            [email, password]
        );

        if (rows.length === 0) {

            return res.json({
                success: false,
                message: "Invalid email or password"
            });

        }

        const user = rows[0];

        res.json({

            success: true,

            message: "Login successful",

            user: {

                id: user.user_id,
                name: user.name,
                email: user.email,
                role: user.role,
                qr_token: user.qr_token

            }

        });

    } catch (error) {

        console.log(
            "Login error:",
            error.message
        );

        res.status(500).json({

            success: false,
            message: "Server error"

        });

    }

});


// ==========================================
// CREATE OUTING REQUEST
// ==========================================

app.post("/outings", async (req, res) => {

    console.log(
        "OUTING REQUEST RECEIVED"
    );

    console.log(req.body);

    const {

        user_id,
        outing_type,
        destination,
        reason,
        outing_date,
        expected_return_date,
        expected_return,
        home_address

    } = req.body;


    // Basic validation

    if (

        !user_id ||
        !outing_type ||
        !reason ||
        !outing_date ||
        !expected_return_date ||
        !expected_return

    ) {

        return res.json({

            success: false,
            message: "Please fill all required fields"

        });

    }


    // HOME outing must have home address

    if (

        outing_type === "HOME" &&
        !home_address

    ) {

        return res.json({

            success: false,
            message: "Home address is required for home outing"

        });

    }


    // LOCAL outing does not need home address

    const finalHomeAddress =

        outing_type === "HOME"
            ? home_address
            : null;


    try {

        await pool.execute(

            `INSERT INTO outings
            (
                user_id,
                outing_type,
                destination,
                reason,
                outing_date,
                expected_return_date,
                expected_return,
                home_address
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,

            [

                user_id,
                outing_type,
                destination,
                reason,
                outing_date,
                expected_return_date,
                expected_return,
                finalHomeAddress

            ]

        );


        res.json({

            success: true,

            message:
                "Outing request submitted successfully"

        });


    } catch (error) {

        console.log(

            "Outing request error:",
            error.message

        );

        res.status(500).json({

            success: false,

            message:
                "Failed to submit outing request"

        });

    }

});


// ==========================================
// WARDEN - GET PENDING OUTINGS
// ==========================================

app.get(
    "/warden/outings",
    requireRole("warden"),
    async (req, res) => {

        try {

            const [rows] = await pool.execute(`

                SELECT

                    outings.outing_id,
                    outings.outing_type,
                    outings.destination,
                    outings.reason,
                    outings.outing_date,
                    outings.expected_return_date,
                    outings.expected_return,
                    outings.home_address,
                    outings.status,

                    users.user_id,
                    users.name,
                    users.email,
                    users.parent_phone

                FROM outings

                JOIN users
                    ON outings.user_id = users.user_id

                WHERE outings.status = 'PENDING'

                ORDER BY outings.created_at DESC

            `);


            res.json({

                success: true,
                outings: rows

            });


        } catch (error) {

            console.log(

                "Warden outing error:",
                error.message

            );

            res.status(500).json({

                success: false,

                message:
                    "Failed to fetch outing requests"

            });

        }

    }
);


// ==========================================
// WARDEN - APPROVE OUTING
// ==========================================

app.put(
    "/warden/outings/:outingId/approve",
    requireRole("warden"),
    async (req, res) => {

        const outingId =
            req.params.outingId;

        const wardenId =
            req.body.warden_id;


        try {

            const [result] = await pool.execute(

                `UPDATE outings

                 SET status = 'APPROVED',
                     approved_by = ?

                 WHERE outing_id = ?
                 AND status = 'PENDING'`,

                [
                    wardenId,
                    outingId
                ]

            );

            if (result.affectedRows === 0) {

                return res.json({
                    success: false,
                    message:
                        "Outing is not pending or was already processed"
                });

            }


            res.json({

                success: true,

                message:
                    "Outing approved successfully"

            });


        } catch (error) {

            console.log(
                "Approve outing error:",
                error.message
            );

            res.status(500).json({

                success: false,

                message:
                    "Failed to approve outing"

            });

        }

    }
);


// ==========================================
// WARDEN - REJECT OUTING
// ==========================================

app.put(
    "/warden/outings/:outingId/reject",
    requireRole("warden"),
    async (req, res) => {

        const outingId =
            req.params.outingId;

        const wardenId =
            req.body.warden_id;

        const rejectionReason =
            req.body.rejection_reason;


        try {

            const [result] = await pool.execute(

                `UPDATE outings

                 SET status = 'REJECTED',
                     approved_by = ?,
                     rejection_reason = ?

                 WHERE outing_id = ?
                 AND status = 'PENDING'`,

                [
                    wardenId,
                    rejectionReason,
                    outingId
                ]

            );

            if (result.affectedRows === 0) {

                return res.json({
                    success: false,
                    message:
                        "Outing is not pending or was already processed"
                });

            }


            res.json({

                success: true,

                message:
                    "Outing rejected successfully"

            });


        } catch (error) {

            console.log(
                "Reject outing error:",
                error.message
            );

            res.status(500).json({

                success: false,

                message:
                    "Failed to reject outing"

            });

        }

    }
);


// ==========================================
// WARDEN - CURRENTLY OUTSIDE STUDENTS
// ==========================================

app.get(
    "/warden/currently-outside",
    requireRole("warden"),
    async (req, res) => {

        try {

            const [rows] = await pool.execute(
                `SELECT
                    outings.outing_id,
                    outings.outing_type,
                    outings.destination,
                    outings.reason,
                    outings.outing_date,
                    outings.expected_return_date,
                    outings.expected_return,
                    outings.actual_out_time,
                    outings.status,

                    users.user_id,
                    users.name,
                    users.phone,
                    users.parent_phone

                 FROM outings

                 JOIN users
                    ON outings.user_id = users.user_id

                 WHERE outings.outing_type = 'LOCAL'
                 AND outings.status = 'OUT'
                 AND outings.actual_in_time IS NULL

                 ORDER BY outings.actual_out_time DESC`
            );

            res.json({
                success: true,
                outings: rows
            });

        } catch (error) {

            console.log(
                "Warden currently outside error:",
                error.message
            );

            res.status(500).json({
                success: false,
                message:
                    "Failed to fetch currently outside students"
            });

        }
    }
);


// ==========================================
// STUDENT - OUTING HISTORY
// ==========================================

app.get(
    "/student/outings/:userId",
    async (req, res) => {

        const userId =
            req.params.userId;

        try {

            const [rows] = await pool.execute(

                `SELECT
                    outing_id,
                    outing_type,
                    destination,
                    reason,
                    outing_date,
                    expected_return_date,
                    expected_return,
                    home_address,
                    actual_out_time,
                    actual_in_time,
                    status,
                    rejection_reason,
                    created_at

                 FROM outings

                 WHERE user_id = ?

                 ORDER BY created_at DESC`,

                [userId]

            );


            res.json({

                success: true,
                outings: rows

            });


        } catch (error) {

            console.log(
                "Student outing history error:",
                error.message
            );

            res.status(500).json({

                success: false,
                message:
                    "Failed to fetch outing history"

            });

        }

    }
);


// ==========================================
// SECURITY - SCAN QR
// ==========================================

app.get(
    "/security/scan/:qrToken",
    requireRole("security"),
    async (req, res) => {

        const qrToken =
            req.params.qrToken;


        try {

            const [rows] =
                await pool.execute(

                    `SELECT

                        users.user_id,
                        users.name,
                        users.email,

                        outings.outing_id,
                        outings.outing_type,
                        outings.destination,
                        outings.reason,
                        outings.outing_date,
                        outings.expected_return_date,
                        outings.expected_return,
                        outings.home_address,
                        outings.status,
                        outings.actual_out_time,
                        outings.actual_in_time

                     FROM users

                     LEFT JOIN outings

                        ON users.user_id =
                           outings.user_id

                        AND outings.status
                        IN ('APPROVED', 'OUT')

                     WHERE users.qr_token = ?

                     ORDER BY outings.created_at DESC

                     LIMIT 1`,

                    [qrToken]

                );


            if (rows.length === 0) {

                return res.json({

                    success: false,

                    message:
                        "Student not found"

                });

            }


            res.json({

                success: true,

                student: rows[0]

            });


        } catch (error) {

            console.log(
                "Security scan error:",
                error.message
            );

            res.status(500).json({

                success: false,

                message:
                    "Failed to scan QR"

            });

        }

    }
);


// ==========================================
// SECURITY - CONFIRM OUT
// ==========================================

app.put(
    "/security/out/:outingId",
    requireRole("security"),
    async (req, res) => {

        const outingId =
            req.params.outingId;

        try {

            const [result] =
                await pool.execute(

                    `UPDATE outings

                     SET actual_out_time = NOW(),
                         status = 'OUT'

                     WHERE outing_id = ?

                     AND status = 'APPROVED'`,

                    [outingId]

                );


            if (result.affectedRows === 0) {

                return res.json({

                    success: false,

                    message:
                        "Outing is not approved or already marked OUT"

                });

            }


            res.json({

                success: true,

                message:
                    "OUT confirmed successfully"

            });


        } catch (error) {

            console.log(
                "Confirm OUT error:",
                error.message
            );

            res.status(500).json({

                success: false,

                message:
                    "Failed to confirm OUT"

            });

        }

    }
);


// ==========================================
// SECURITY - CONFIRM IN
// ==========================================

app.put(
    "/security/in/:outingId",
    requireRole("security"),
    async (req, res) => {

        const outingId =
            req.params.outingId;

        try {

            const [result] =
                await pool.execute(

                    `UPDATE outings

                     SET actual_in_time = NOW(),
                         status = 'COMPLETED'

                     WHERE outing_id = ?

                     AND status = 'OUT'`,

                    [outingId]

                );


            if (result.affectedRows === 0) {

                return res.json({

                    success: false,

                    message:
                        "Outing is not currently marked OUT"

                });

            }


            res.json({

                success: true,

                message:
                    "IN confirmed successfully"

            });


        } catch (error) {

            console.log(
                "Confirm IN error:",
                error.message
            );

            res.status(500).json({

                success: false,

                message:
                    "Failed to confirm IN"

            });

        }

    }
);


// ==========================================
// STUDENT REGISTRATION
// ==========================================

app.post("/register", async (req, res) => {

    const {
        name,
        email,
        password,
        phone,
        parent_phone
    } = req.body;

    if (
        !name ||
        !email ||
        !password ||
        !phone ||
        !parent_phone
    ) {
        return res.json({
            success: false,
            message: "Please fill all required fields"
        });
    }

    try {

        const [existingUser] = await pool.execute(
            "SELECT user_id FROM users WHERE email = ?",
            [email]
        );

        if (existingUser.length > 0) {
            return res.json({
                success: false,
                message: "Email already registered"
            });
        }

        const qrToken =
            "QR_" +
            Date.now() +
            "_" +
            Math.random()
                .toString(36)
                .substring(2, 8);

        await pool.execute(
            `INSERT INTO users
            (
                name,
                email,
                password,
                role,
                qr_token,
                parent_phone,
                phone
            )
            VALUES (?, ?, ?, 'student', ?, ?, ?)`,
            [
                name,
                email,
                password,
                qrToken,
                parent_phone,
                phone
            ]
        );

        res.json({
            success: true,
            message: "Registration successful"
        });

    } catch (error) {

        console.log(
            "Registration error:",
            error.message
        );

        res.status(500).json({
            success: false,
            message: "Registration failed"
        });
    }
});


// ==========================================
// ADMIN - STATISTICS
// ==========================================

app.get(
    "/admin/stats",
    requireRole("admin"),
    async (req, res) => {

        try {

            const [rows] = await pool.execute(
                `SELECT
                    SUM(role = 'student') AS total_students,
                    SUM(role = 'warden') AS total_wardens,
                    SUM(role = 'security') AS total_security,
                    COUNT(*) AS total_users
                 FROM users`
            );

            res.json({
                success: true,
                stats: {
                    total_students: rows[0].total_students,
                    total_wardens: rows[0].total_wardens,
                    total_security: rows[0].total_security,
                    total_users: rows[0].total_users
                }
            });

        } catch (error) {

            console.log(
                "Admin stats error:",
                error.message
            );

            res.status(500).json({
                success: false,
                message: "Failed to fetch admin statistics"
            });

        }
    }
);


app.get(
    "/admin/outings/date/:date",
    requireRole("admin"),
    async (req, res) => {

        const date = req.params.date;

        try {

            const [rows] = await pool.execute(
                `SELECT
                    outings.outing_id,
                    outings.outing_type,
                    outings.destination,
                    outings.home_address,
                    outings.reason,
                    outings.outing_date,
                    outings.expected_return_date,
                    outings.expected_return,
                    outings.actual_out_time,
                    outings.actual_in_time,
                    outings.status,
                    users.name
                 FROM outings
                 JOIN users
                    ON outings.user_id = users.user_id
                 WHERE outings.outing_date = ?
                 ORDER BY outings.created_at DESC`,
                [date]
            );

            res.json({
                success: true,
                outings: rows
            });

        } catch (error) {

            console.log(
                "Admin date outings error:",
                error.message
            );

            res.status(500).json({
                success: false,
                message: "Failed to fetch outings for date"
            });

        }

    }
);


// ==========================================
// ADMIN - GET ALL OUTINGS
// ==========================================

app.get(
    "/admin/outings",
    requireRole("admin"),
    async (req, res) => {

        try {

            const [rows] =
                await pool.execute(

                    `SELECT
                        outings.outing_id,
                        outings.outing_type,
                        outings.destination,
                        outings.home_address,
                        outings.outing_date,
                        outings.expected_return_date,
                        outings.expected_return,
                        outings.status,
                        outings.actual_out_time,
                        outings.actual_in_time,
                        users.name

                     FROM outings

                     JOIN users
                        ON outings.user_id =
                           users.user_id

                     ORDER BY
                        outings.created_at DESC`

                );


            res.json({

                success: true,

                outings: rows

            });


        } catch (error) {

            console.log(
                "Admin outings error:",
                error.message
            );

            res.status(500).json({

                success: false,

                message:
                    "Failed to fetch outings"

            });

        }

    }
);


// ==========================================
// ADMIN - CREATE STAFF ACCOUNT
// ==========================================

app.post(
    "/admin/create-staff",
    requireRole("admin"),
    async (req, res) => {

        const {
            name,
            email,
            password,
            role
        } = req.body;


        // Check fields

        if (
            !name ||
            !email ||
            !password ||
            !role
        ) {

            return res.json({

                success: false,

                message:
                    "Please fill all fields"

            });

        }


        // Only Warden and Security

        if (
            role !== "warden" &&
            role !== "security"
        ) {

            return res.json({

                success: false,

                message:
                    "Invalid staff role"

            });

        }


        try {

            // Check duplicate email

            const [existingUser] =
                await pool.execute(

                    `SELECT user_id
                     FROM users
                     WHERE email = ?`,

                    [email]

                );


            if (existingUser.length > 0) {

                return res.json({

                    success: false,

                    message:
                        "Email already registered"

                });

            }


            // Only ONE Warden

            if (role === "warden") {

                const [existingWarden] =
                    await pool.execute(

                        `SELECT user_id
                         FROM users
                         WHERE role = 'warden'`

                    );


                if (existingWarden.length > 0) {

                    return res.json({

                        success: false,

                        message:
                            "A Warden account already exists"

                    });

                }

            }


            // Create staff account

            await pool.execute(

                `INSERT INTO users
                (
                    name,
                    email,
                    password,
                    role
                )

                VALUES (?, ?, ?, ?)`,

                [
                    name,
                    email,
                    password,
                    role
                ]

            );


            res.json({

                success: true,

                message:

                    role === "warden"

                        ? "Warden account created successfully"

                        : "Security account created successfully"

            });


        } catch (error) {

            console.log(
                "Create staff error:",
                error.message
            );

            res.status(500).json({

                success: false,

                message:
                    "Failed to create staff account"

            });

        }

    }
);


// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/health", (req, res) => {

    res.json({

        success: true,

        message:
            "Hostel Outing backend is running",

        version:
            "UPDATED"

    });

});


/* ==========================================
   ADMIN - GET ALL USERS
========================================== */

app.get(
    "/admin/users",
    requireRole("admin"),
    async (req, res) => {
        try {
            const [rows] = await pool.execute(`
                SELECT
                    user_id,
                    name,
                    email,
                    role,
                    parent_phone,
                    phone,
                    qr_token
                FROM users
                ORDER BY user_id DESC
            `);

            res.json({
                success: true,
                users: rows
            });

        } catch (error) {
            console.log("Admin users error:", error.message);

            res.status(500).json({
                success: false,
                message: "Failed to fetch users"
            });
        }
    }
);


// ==========================================
// 404 HANDLER
// ==========================================

app.use((req, res) => {

    res.status(404).json({

        success: false,

        message:
            `Route not found: ${req.method} ${req.originalUrl}`

    });

});




// ==========================================
// TEST MYSQL CONNECTION
// ==========================================

async function testMySQLConnection() {

    try {

        const connection =
            await pool.getConnection();

        console.log(
            "MySQL connected successfully!"
        );

        connection.release();

    } catch (error) {

        console.log(
            "MySQL connection failed:"
        );

        console.log(
            error.message
        );

    }

}


// ==========================================
// START SERVER
// ==========================================

const PORT = process.env.PORT || 5000;

console.log(
    "HOSTEL OUTING SERVER - UPDATED VERSION"
);

app.listen(PORT, () => {

    console.log(
        `Server is running on port ${PORT}`
    );

    testMySQLConnection();

});
