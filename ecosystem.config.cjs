module.exports = {
  apps: [
    {
      name: 'lanchonete-backend',
      cwd: './backend',
      script: 'npm',
      args: 'start',
      env: {
        NODE_ENV: 'production',
        PORT: '4000',
        // Após npm run build --prefix frontend, a API serve o dist na mesma origem (upload do Quadrante).
        SERVE_FRONTEND: 'true'
      }
    },
    // Opcional: UI só no :4173. Prefira http://<host>:4000 com SERVE_FRONTEND=true para evitar 413 no upload.
    {
      name: 'lanchonete-frontend',
      cwd: './frontend',
      script: 'npm',
      args: 'run preview -- --host 0.0.0.0 --port 4173',
      env: {
        NODE_ENV: 'production'
      }
    }
  ]
};
