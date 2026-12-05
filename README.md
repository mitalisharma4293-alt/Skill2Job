# Skill2Job

Career guidance and live job search for BTech CSE students and freshers.

## Features
- Choose skills; AI turns them into job searches
- Live job and internship listings in India (Adzuna), with apply links
- Recommendations ranked by matching skills
- AI career guidance from three viewpoints (Groq)

## Run on your computer
1. Install Node.js 18 or newer.
2. Create `backend/.env`:

```
GROQ_API_KEY=your_key
ADZUNA_APP_ID=your_id
ADZUNA_APP_KEY=your_key
```

3. In the project folder:

```
cd backend && npm install && cd ..
npm start
```

4. Open http://localhost:3001

## Tests
`npm test`

## Put it online (Render)
1. Upload the project to a GitHub repository. Never upload any `.env` file.
2. On render.com choose New, then Blueprint, and select the repository.
3. Enter the three keys when asked.
