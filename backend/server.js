const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const { createApp } = require("./app");

const PORT = process.env.PORT || 3001;

// On this computer the site stays private. A hosting service (Render) needs it open.
const HOST = process.env.HOST || (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");

createApp().listen(PORT, HOST, () => {
    console.log(`Skill2Job is running at http://localhost:${PORT}`);
});
