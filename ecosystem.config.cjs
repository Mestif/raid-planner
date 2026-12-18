/** PM2 config for production. Usage: pm2 start ecosystem.config.cjs */
module.exports = {
  apps: [
    {
      name: "wow-split",
      script: "server/server.js",
      cwd: __dirname,
      env: { API_PORT: 80 },
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "300M",
      autorestart: true,
      watch: false,
    },
  ],
};
