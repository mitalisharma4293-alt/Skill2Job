const { useEffect, useMemo, useState } = React;

const skillCategories = [
  {
    title: 'Languages',
    skills: ['JavaScript', 'TypeScript', 'Python', 'C++', 'Java']
  },
  {
    title: 'Web Development',
    skills: ['React', 'Next.js', 'HTML/CSS', 'Tailwind CSS', 'Node.js']
  },
  {
    title: 'Backend',
    skills: ['REST APIs', 'GraphQL', 'SQL', 'MongoDB', 'System Design']
  },
  {
    title: 'Mobile Development',
    skills: ['Flutter', 'React Native', 'SwiftUI', 'Kotlin']
  },
  {
    title: 'Data & AI',
    skills: ['Python', 'Pandas', 'Machine Learning', 'NLP', 'LLMs']
  },
  {
    title: 'CS Fundamentals',
    skills: ['Data Structures', 'Algorithms', 'OOP', 'DBMS', 'Operating Systems']
  }
];

const processSteps = [
  { title: 'Share your profile', text: 'Tell us your goals, current year, and the skills you are building.' },
  { title: 'Pick your stack', text: 'Choose the technologies you want to highlight and grow.' },
  { title: 'Discover matched roles', text: 'See internships and jobs tailored to your profile and interests.' },
  { title: 'Launch faster', text: 'Apply confidently and get guided suggestions to strengthen your portfolio.' }
];

const formatPosted = (value) => value
  ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  : 'date not listed';

const levelOptions = [
  { value: 'internship', label: 'Internship' },
  { value: 'fresher', label: 'Fresher / Junior' },
  { value: 'any', label: 'All levels' }
];

const renderMarkdown = (text = '') => {
  const source = String(text || '').replace(/\r\n/g, '\n');

  if (!source.trim()) {
    return '';
  }

  if (typeof window === 'undefined' || !window.marked || !window.DOMPurify) {
    return source
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br />');
  }

  const parsedHtml = window.marked.parse(source, {
    gfm: true,
    breaks: true,
    headerIds: false,
    mangle: false,
    smartLists: true
  });

  return window.DOMPurify.sanitize(parsedHtml, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel'],
    ADD_TAGS: ['br']
  });
};

function App() {
  const [activePage, setActivePage] = useState('home');
  const [loading, setLoading] = useState(true);
  const [selectedSkills, setSelectedSkills] = useState(['React', 'JavaScript', 'Python']);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    year: 'Second Year',
    goal: 'Internship',
    handle: ''
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [level, setLevel] = useState('internship');
  const [location, setLocation] = useState('');
  const [liveJobs, setLiveJobs] = useState([]);
  const [searchInfo, setSearchInfo] = useState(null);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobsError, setJobsError] = useState('');
  const [featured, setFeatured] = useState({ jobs: [], status: 'loading' });
  const [selectedJob, setSelectedJob] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiResponses, setAiResponses] = useState([]);
  const [aiLoadingResponses, setAiLoadingResponses] = useState(false);
  const [aiBestIndex, setAiBestIndex] = useState(null);
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    fetch('/api/featured-jobs')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('unavailable'))))
      .then((data) => setFeatured({ jobs: data.jobs, status: 'ready' }))
      .catch(() => setFeatured({ jobs: [], status: 'error' }));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setLoading(false), 750);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (loading) return undefined;

    const nodes = Array.from(document.querySelectorAll('.stat-number'));
    if (!nodes.length) return undefined;

    const rafIds = [];

    nodes.forEach((node, index) => {
      const target = Number(node.dataset.target || 0);
      const suffix = node.dataset.suffix || '';
      const duration = 900 + index * 180;
      let start = null;

      const tick = (timestamp) => {
        if (!start) start = timestamp;
        const progress = Math.min((timestamp - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const nextValue = Math.round(target * eased);
        node.textContent = `${nextValue}${suffix}`;

        if (progress < 1) {
          const rafId = window.requestAnimationFrame(tick);
          rafIds.push(rafId);
        } else {
          node.textContent = `${target}${suffix}`;
        }
      };

      const initialRaf = window.requestAnimationFrame(tick);
      rafIds.push(initialRaf);
    });

    return () => {
      rafIds.forEach((id) => window.cancelAnimationFrame(id));
    };
  }, [loading]);

  const progress = useMemo(() => {
    const entries = Object.values(formData).filter(Boolean);
    return Math.round((entries.length / 5) * 100);
  }, [formData]);

  const filteredJobs = useMemo(() => {
    return liveJobs.filter((job) => (
      `${job.title} ${job.company} ${job.location} ${job.description}`.toLowerCase().includes(searchTerm.toLowerCase())
    ));
  }, [liveJobs, searchTerm]);

  const recommendedJobs = useMemo(() => liveJobs.filter((job) => job.matchedSkills.length > 0), [liveJobs]);

  const skillsChanged = searchInfo !== null && searchInfo.skills !== [...selectedSkills].sort().join('|');

  const findJobs = async () => {
    setActivePage('find-jobs');
    setJobsLoading(true);
    setJobsError('');
    setSearchTerm('');

    try {
      const res = await fetch('/api/search-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skills: selectedSkills, location, level })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Job search failed');

      setLiveJobs(data.jobs);
      setSearchInfo({ queries: data.queries, skills: [...selectedSkills].sort().join('|') });
    } catch (err) {
      setLiveJobs([]);
      setSearchInfo(null);
      setJobsError(err.message || String(err));
    } finally {
      setJobsLoading(false);
    }
  };

  const renderJobCard = (job) => (
    <div className="job-card" key={job.id}>
      <div>
        <strong>{job.title}</strong>
        <div className="job-meta">{job.company} • {job.location}</div>
      </div>
      {job.matchedSkills.length > 0 && (
        <div className="skill-list">
          {job.matchedSkills.map((skill) => <span className="pill" key={skill}>{skill}</span>)}
        </div>
      )}
      <div className="helper-text">{job.description.slice(0, 160)}{job.description.length > 160 ? '…' : ''}</div>
      <div className="job-meta">Salary: {job.salary || 'Not disclosed'}</div>
      <div className="job-meta">Posted: {formatPosted(job.postedAt)}</div>
      <div className="job-actions">
        <button className="btn btn-secondary" onClick={() => setSelectedJob(job)}>View Details</button>
        <a className="btn btn-primary" href={job.url} target="_blank" rel="noopener noreferrer">Apply</a>
      </div>
    </div>
  );

  const guidance = useMemo(() => {
    const hasWeb = selectedSkills.some((skill) => ['React', 'Next.js', 'HTML/CSS', 'Tailwind CSS'].includes(skill));
    const hasData = selectedSkills.some((skill) => ['Python', 'Machine Learning', 'NLP', 'LLMs'].includes(skill));
    const uniqueSkills = selectedSkills.slice(0, 4).join(', ');

    return {
      role: hasWeb ? 'Frontend Product Intern' : hasData ? 'AI Product Analyst' : 'Full Stack Intern',
      learn: hasWeb ? ['TypeScript', 'Design systems', 'Accessibility'] : hasData ? ['SQL', 'Model evaluation', 'Prompt engineering'] : ['System design', 'Testing', 'Deployment'],
      projects: hasWeb
        ? ['Build a polished portfolio site', 'Create a mini SaaS dashboard', 'Rebuild a landing page with animation']
        : hasData
          ? ['Ship a small ML app', 'Build a RAG demo with your own data', 'Create an evaluation dashboard']
          : ['Create a REST API with tests', 'Build a task tracker app', 'Design a deployment workflow'],
      roadmap: hasWeb
        ? ['Month 1: Build a strong React portfolio and publish one polished project', 'Month 2: Strengthen TypeScript, design systems, and responsive UI habits', 'Month 3: Add one full-stack mini project with clean APIs and auth', 'Month 4: Practice interviews and improve GitHub README and case studies', 'Month 5: Contribute to open source or freelance work for real-world experience', 'Month 6: Target internships with a refined portfolio and recruiter-ready resume']
        : hasData
          ? ['Month 1: Finish one Python-based ML or LLM project end to end', 'Month 2: Learn SQL, evaluation metrics, and prompt design fundamentals', 'Month 3: Build a dashboard for model outputs and business insights', 'Month 4: Improve deployment skills with APIs and cloud basics', 'Month 5: Add writing and storytelling around your project outcomes', 'Month 6: Apply to analyst and AI product roles with a proof-based portfolio']
          : ['Month 1: Build a strong backend foundation with APIs and databases', 'Month 2: Add testing, deployment, and system design practice', 'Month 3: Ship one full-stack product with clean architecture', 'Month 4: Improve interview prep and problem-solving consistency', 'Month 5: Expand your portfolio with one real-world feature', 'Month 6: Apply to internships and full-time roles with stronger project evidence'],
      gaps: hasWeb
        ? ['TypeScript fluency for scalable component work', 'Accessibility and UI polish for production apps', 'Experience with design systems and real product constraints']
        : hasData
          ? ['SQL and data storytelling for decision-making', 'Model evaluation and prompt engineering depth', 'Deployment experience for AI apps and demos']
          : ['System design depth and API scalability patterns', 'Testing discipline and debugging speed', 'Cloud deployment and production-ready workflow habits']
    };
  }, [selectedSkills]);

  const toggleSkill = (skill) => {
    setSelectedSkills((prev) => prev.includes(skill) ? prev.filter((item) => item !== skill) : [...prev, skill]);
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    setLevel(formData.goal === 'Internship' ? 'internship' : formData.goal === 'Full Time' ? 'fresher' : 'any');
    setActivePage('skills');
  };

  const renderPage = () => {
    if (loading) {
      return (
        <div className="page">
          <div className="skeleton">
            <div className="skeleton-block" style={{ width: '70%' }} />
            <div className="skeleton-block" style={{ width: '100%' }} />
            <div className="skeleton-block" style={{ width: '84%' }} />
            <div className="skeleton-block" style={{ width: '92%' }} />
          </div>
        </div>
      );
    }

    switch (activePage) {
      case 'home':
        return (
          <div className="page">
            <section className="hero">
              <div className="hero-copy">
                <div className="pill">Built for BTech CSE students</div>
                <h1>Land your first tech job faster.</h1>
                <p>Skill2Job helps ambitious students discover internships, build a strong profile, and get AI-guided recommendations for real opportunities in software and product teams.</p>
                <div className="hero-actions">
                  <button className="btn btn-primary" onClick={() => setActivePage('get-started')}>Get Started</button>
                  <button className="btn btn-secondary" onClick={() => setActivePage('find-jobs')}>Browse Jobs</button>
                </div>
                <div className="stat-grid">
                  <div className="stat-card"><strong>Live</strong><span>Job listings</span></div>
                  <div className="stat-card"><strong className="stat-number" data-target="6">6</strong><span>Skill tracks</span></div>
                  <div className="stat-card"><strong>AI</strong><span>Powered guidance</span></div>
                </div>
              </div>
              <div className="hero-card">
                <div className="section-title">
                  <h2>Latest internships</h2>
                  <button className="link-btn" onClick={() => setActivePage('find-jobs')}>View all</button>
                </div>
                {featured.status === 'loading' && <div className="ai-spinner">Loading live jobs…</div>}
                {featured.status === 'error' && <div className="helper-text">Live jobs could not be loaded right now. Please try again later.</div>}
                {featured.status === 'ready' && featured.jobs.length === 0 && <div className="helper-text">No recent internships found.</div>}
                {featured.jobs.map((job) => (
                  <div className="job-card" key={job.id}>
                    <div>
                      <strong>{job.title}</strong>
                      <div className="job-meta">{job.company} • {job.location}</div>
                    </div>
                    <div className="job-meta">Posted: {formatPosted(job.postedAt)}</div>
                    <div className="job-actions">
                      <button className="btn btn-secondary" onClick={() => setSelectedJob(job)}>View Details</button>
                      <a className="btn btn-primary" href={job.url} target="_blank" rel="noopener noreferrer">Apply</a>
                    </div>
                  </div>
                ))}
                {featured.jobs.length > 0 && <a className="link-btn" href="https://www.adzuna.in" target="_blank" rel="noopener noreferrer">Jobs by Adzuna</a>}
              </div>
            </section>

            <section>
              <div className="section-title">
                <h2>How it works</h2>
              </div>
              <div className="steps-grid">
                {processSteps.map((step, idx) => (
                  <div className="step-card" key={step.title}>
                    <strong>{idx + 1}. {step.title}</strong>
                    <span className="helper-text">{step.text}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        );
      case 'get-started':
        return (
          <div className="page">
            <section className="panel">
              <div className="section-title">
                <h2>Get started</h2>
                <span className="pill">{progress}% complete</span>
              </div>
              <div className="progress-wrap">
                <div className="progress-bar"><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
              </div>
              <div className="form-grid">
                <form onSubmit={handleSubmit}>
                  <div className="field">
                    <label htmlFor="name">Name</label>
                    <input id="name" name="name" value={formData.name} onChange={handleChange} placeholder="Aarav Sharma" required />
                  </div>
                  <div className="field">
                    <label htmlFor="email">Email</label>
                    <input id="email" name="email" type="email" value={formData.email} onChange={handleChange} placeholder="aarav@college.edu" required />
                  </div>
                  <div className="field">
                    <label htmlFor="year">Current Year</label>
                    <select id="year" name="year" value={formData.year} onChange={handleChange}>
                      <option>First Year</option>
                      <option>Second Year</option>
                      <option>Third Year</option>
                      <option>Fourth Year</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="goal">Job Goal</label>
                    <select id="goal" name="goal" value={formData.goal} onChange={handleChange}>
                      <option>Internship</option>
                      <option>Full Time</option>
                      <option>Freelance</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="handle">LeetCode Handle</label>
                    <input id="handle" name="handle" value={formData.handle} onChange={handleChange} placeholder="Optional" />
                  </div>
                  <button className="btn btn-primary" type="submit">Save profile</button>
                </form>
                <div className="panel" style={{ background: 'rgba(255,255,255,0.02)' }}>
                  <h3 style={{ marginTop: 0 }}>Why this helps</h3>
                  <p className="helper-text">Your profile powers the recommendations you see on the next pages, from job matches to portfolio guidance.</p>
                  {submitted ? <div className="pill">Profile ready for recommendations</div> : <div className="helper-text">Fill out the form and unlock your tailored experience.</div>}
                </div>
              </div>
            </section>
          </div>
        );
      case 'skills':
        return (
          <div className="page">
            <section className="panel">
              <div className="section-title">
                <h2>Skills</h2>
                <span className="pill">{selectedSkills.length} selected</span>
              </div>
              <p className="helper-text">Choose the skills you want to highlight. Skill2Job uses them to shape your job matches and guidance.</p>
              <div className="skills-layout">
                {skillCategories.map((category) => (
                  <div className="category-group" key={category.title}>
                    <div className="category-title">
                      <strong>{category.title}</strong>
                      <span className="helper-text">Tap to add</span>
                    </div>
                    <div className="skill-list">
                      {category.skills.map((skill) => (
                        <button key={skill} className={`skill-card ${selectedSkills.includes(skill) ? 'active' : ''}`} onClick={() => toggleSkill(skill)}>
                          {skill}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: '1.4rem' }}>
                <button className="btn btn-primary" disabled={!selectedSkills.length || jobsLoading} onClick={findJobs}>
                  Find jobs for these skills
                </button>
              </div>
            </section>
          </div>
        );
      case 'find-jobs':
        return (
          <div className="page">
            <section className="panel">
              <div className="section-title">
                <h2>Find Jobs</h2>
                {searchInfo && <span className="pill">{filteredJobs.length} roles</span>}
              </div>
              <p className="helper-text">Searching with your skills: {selectedSkills.join(', ') || 'none selected yet'}</p>
              <form className="filter-row" onSubmit={(event) => { event.preventDefault(); if (selectedSkills.length && !jobsLoading) findJobs(); }}>
                <input className="search-input" placeholder="City (optional), e.g. Bangalore" value={location} onChange={(event) => setLocation(event.target.value)} />
                <div className="filter-group">
                  {levelOptions.map((option) => (
                    <button type="button" key={option.value} className={`filter-btn ${level === option.value ? 'active' : ''}`} onClick={() => setLevel(option.value)}>{option.label}</button>
                  ))}
                </div>
                <button type="submit" className="btn btn-primary" disabled={!selectedSkills.length || jobsLoading}>
                  {jobsLoading ? 'Searching…' : 'Search live jobs'}
                </button>
              </form>
              {!selectedSkills.length && <div className="helper-text">Select at least one skill on the Skills page.</div>}
              {jobsError && <div className="ai-error">{jobsError}</div>}
              {jobsLoading && <div className="ai-spinner">Searching live job listings…</div>}
              {!jobsLoading && searchInfo && (
                <>
                  <p className="helper-text">AI searched for: {searchInfo.queries.join(', ')}</p>
                  {skillsChanged && <p className="helper-text">Your skills changed. Search again to update these results.</p>}
                  {liveJobs.length > 0 && (
                    <div className="filter-row">
                      <input className="search-input" placeholder="Filter these results by title, company, or keyword" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} />
                    </div>
                  )}
                  {liveJobs.length === 0 && <div className="helper-text">No jobs found. Try removing the city, choosing "All levels", or picking different skills.</div>}
                  <div className="jobs-grid">{filteredJobs.map(renderJobCard)}</div>
                  <p className="helper-text"><a className="link-btn" href="https://www.adzuna.in" target="_blank" rel="noopener noreferrer">Jobs by Adzuna</a></p>
                </>
              )}
            </section>
          </div>
        );
      case 'recommended':
        return (
          <div className="page">
            <section className="panel">
              <div className="section-title">
                <h2>Recommended</h2>
                <span className="pill">Most matching skills first</span>
              </div>
              {skillsChanged && <p className="helper-text">Your skills changed. Search again to update these results.</p>}
              {recommendedJobs.length === 0 && (
                <p className="helper-text">{searchInfo ? 'None of the current results mention your selected skills.' : 'Run a live job search to see recommendations.'}</p>
              )}
              {(recommendedJobs.length === 0 || skillsChanged) && (
                <button className="btn btn-primary" disabled={!selectedSkills.length || jobsLoading} onClick={findJobs}>Search live jobs</button>
              )}
              <div className="jobs-grid">{recommendedJobs.map(renderJobCard)}</div>
              {recommendedJobs.length > 0 && <p className="helper-text"><a className="link-btn" href="https://www.adzuna.in" target="_blank" rel="noopener noreferrer">Jobs by Adzuna</a></p>}
            </section>
          </div>
        );
      case 'ai-guidance':
        return (
          <div className="page">
            <section className="panel">
              <div className="section-title">
                <h2>AI Guidance</h2>
                <span className="pill">Personalized for you</span>
              </div>
              <div className="guides-grid">
                <div className="guide-card">
                  <strong>Best-fit starter role</strong>
                  <div className="helper-text">{guidance.role}</div>
                </div>
                <div className="guide-card">
                  <strong>What to learn next</strong>
                  <ul className="guide-list">
                    {guidance.learn.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
                <div className="guide-card">
                  <strong>Portfolio projects</strong>
                  <ul className="guide-list">
                    {guidance.projects.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
              </div>
              <div className="section-title" style={{ marginTop: '1.2rem' }}>
                <h2>6-month roadmap</h2>
              </div>
              <div className="guides-grid">
                {guidance.roadmap.map((item) => {
                  const [title, ...rest] = item.split(':');
                  return (
                    <div className="guide-card" key={item}>
                      <strong>{title}</strong>
                      <div className="helper-text">{rest.join(':').trim()}</div>
                    </div>
                  );
                })}
              </div>
              <div className="section-title" style={{ marginTop: '1.2rem' }}>
                <h2>Skill gap analysis</h2>
              </div>
              <div className="guides-grid">
                <div className="guide-card">
                  <strong>Current strengths</strong>
                  <div className="helper-text">{selectedSkills.slice(0, 4).join(', ')}</div>
                </div>
                <div className="guide-card">
                  <strong>Priority gaps</strong>
                  <ul className="guide-list">
                    {guidance.gaps.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </div>
                <div className="guide-card">
                  <strong>Suggested weekly focus</strong>
                  <div className="helper-text">Spend 4–5 focused hours each week building projects, revising fundamentals, and documenting progress to close the gap faster.</div>
                </div>
              </div>
              <div className="section-title" style={{ marginTop: '1.2rem' }}>
                <h2>Current skill focus</h2>
              </div>
              <div className="skill-list">
                {selectedSkills.map((skill) => <span className="pill" key={skill}>{skill}</span>)}
              </div>
              <div className="section-title" style={{ marginTop: '1.4rem' }}>
                <h2>Ask the AI</h2>
                <span className="helper-text">Chat-style guidance from three perspectives</span>
              </div>
              <div className="ai-chat">
                <div className="ai-input-wrap">
                  <input className="ai-input" maxLength={500} placeholder="Ask a career question, e.g. 'What jobs suit me for Python and React skills?'" value={aiQuestion} onChange={(e) => setAiQuestion(e.target.value)} />
                  <button className="btn btn-primary" onClick={async () => {
                    if (!aiQuestion.trim()) return;
                    setAiLoadingResponses(true);
                    setAiResponses([]);
                    setAiBestIndex(null);
                    setAiError('');

                    try {
                      const backendUrl = '/api/chat-three';
                      const res = await fetch(backendUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          question: aiQuestion,
                          skills: selectedSkills
                        })
                      });

                      const data = await res.json();
                      if (!res.ok) {
                        setAiError(data.error || 'Failed to get responses');
                        return;
                      }

                      setAiResponses(data.responses);
                      setAiBestIndex(data.bestIndex);
                    } catch (err) {
                      setAiError(`Error: ${err.message || String(err)}. Make sure the Skill2Job server is running.`);
                    } finally {
                      setAiLoadingResponses(false);
                    }
                  }}>Ask</button>
                </div>

                <div className="ai-results">
                  {aiError && <div className="ai-error">{aiError}</div>}
                  {aiLoadingResponses && <div className="ai-spinner">Loading responses…</div>}
                  {!aiLoadingResponses && aiResponses.length === 0 && !aiError && <div className="helper-text">Ask a question to get three perspectives.</div>}
                  <div className="ai-cards">
                    {aiResponses.map((resp, idx) => (
                      <div className="ai-card" key={resp.label}>
                        <div className="ai-card-head">
                          <strong>{resp.label}</strong>
                          {aiBestIndex === idx && <span className="tag best-pick">Best Pick</span>}
                        </div>
                        <div
                          className="helper-text markdown-body"
                          style={{ marginTop: '0.6rem' }}
                          dangerouslySetInnerHTML={{ __html: renderMarkdown(resp.text) }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="app-shell">
      <nav className="navbar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <span>Skill2Job</span>
        </div>
        <div className="nav-links">
          {['home', 'get-started', 'skills', 'find-jobs', 'recommended', 'ai-guidance'].map((page) => (
            <button key={page} className={`nav-link ${activePage === page ? 'active' : ''}`} onClick={() => setActivePage(page)}>
              {page === 'home' ? 'Home' : page === 'get-started' ? 'Get Started' : page === 'skills' ? 'Skills' : page === 'find-jobs' ? 'Find Jobs' : page === 'recommended' ? 'Recommended' : 'AI Guidance'}
            </button>
          ))}
        </div>
      </nav>
      {renderPage()}
      {selectedJob && (
        <div className="detail-overlay" onClick={() => setSelectedJob(null)}>
          <div className="detail-card" onClick={(event) => event.stopPropagation()}>
            <h3>{selectedJob.title}</h3>
            <div className="job-meta">{selectedJob.company} • {selectedJob.location}</div>
            <div className="job-meta">Salary: {selectedJob.salary || 'Not disclosed'} • Posted: {formatPosted(selectedJob.postedAt)}</div>
            <p className="helper-text">{selectedJob.description || 'No description provided.'}</p>
            <p className="helper-text">This is a short preview. Open the original listing for full details.</p>
            <div className="detail-actions">
              <button className="btn btn-secondary" onClick={() => setSelectedJob(null)}>Close</button>
              <a className="btn btn-primary" href={selectedJob.url} target="_blank" rel="noopener noreferrer">Apply on original site</a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
