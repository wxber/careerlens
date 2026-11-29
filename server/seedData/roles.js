import { QUIZZES } from './skills.js';

// Task builders: [type, title, skill, resourceName, url, hours, extra]
const L = (title, skill, resourceName, url, hours) => ({ itemType: 'LEARN', title, skill, resourceName, url, hours });
const P = (title, skill, resourceName, url, hours) => ({ itemType: 'PRACTICE', title, skill, resourceName, url, hours });
const C = (title, skill, hours = 1) => ({ itemType: 'CHECK', title, skill, hours, quizQuestions: QUIZZES[skill] });
const B = (title, skill, hours, projectBrief) => ({ itemType: 'BUILD', title, skill, hours, projectBrief });

const DISCLOSURE = 'Regional demand values are an editorial relative index (not a measured statistic). Salary ranges are intentionally empty until sourced figures are added by an administrator. See the linked sources for official data.';
const PH = (n) => ['Foundations', 'Core Skills', 'Build', 'Job-Ready'][n];
const DESC = [
  'Build the fundamentals everything else depends on.',
  'Learn the main tools and practise them on small exercises.',
  'Apply your skills in a real project and publish it publicly.',
  'Deploy, polish your portfolio and prepare for applications.'
];

export const ROLES = [
  {
    slug: 'backend-nodejs-developer', title: 'Backend (Node.js) Developer', category: 'Backend', demandLevel: 'HIGH',
    summary: 'Design and build server-side applications, APIs and databases with Node.js.',
    outlook5Yr: 'See the official employment projections linked in sources (U.S. BLS Occupational Outlook Handbook).',
    entryLevelNote: 'Junior roles usually expect a portfolio of working APIs, Git fluency and basic database knowledge.',
    regionalDemand: { northAmerica: 80, europe: 70, mena: 55, southAsia: 65, remote: 75 },
    jobDescriptionSummary: 'Backend developers build and maintain REST APIs, model data, secure authentication, write automated tests and deploy services.',
    coreTechTags: ['Node.js', 'Express', 'MongoDB', 'REST', 'JWT', 'Git', 'Docker'],
    sources: [
      { name: 'U.S. BLS - Software Developers', url: 'https://www.bls.gov/ooh/computer-and-information-technology/software-developers.htm' },
      { name: 'roadmap.sh - Backend', url: 'https://roadmap.sh/backend' }
    ],
    phases: [
      [L('JavaScript fundamentals', 'javascript', 'MDN: JavaScript', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting', 20),
       L('Git & GitHub basics', 'git', 'Git documentation', 'https://git-scm.com/doc', 6),
       L('HTTP and REST fundamentals', 'rest-api', 'MDN: HTTP', 'https://developer.mozilla.org/en-US/docs/Web/HTTP', 5),
       C('Check: JavaScript basics', 'javascript')],
      [L('Node.js runtime & modules', 'nodejs', 'Node.js Learn', 'https://nodejs.org/en/learn', 8),
       L('Express routing & middleware', 'express', 'Express guide', 'https://expressjs.com/en/guide/routing.html', 8),
       L('MongoDB & Mongoose CRUD', 'mongodb', 'MongoDB CRUD docs', 'https://www.mongodb.com/docs/manual/crud/', 10),
       P('Practice: build REST CRUD endpoints', 'rest-api', 'Express guide', 'https://expressjs.com/', 8),
       L('Authentication with JWT & bcrypt', 'auth-security', 'JWT introduction', 'https://jwt.io/introduction', 6),
       C('Check: Node.js & Express', 'nodejs')],
      [L('Testing with the Node.js test runner', 'testing', 'Node.js test runner', 'https://nodejs.org/api/test.html', 6),
       B('Build: Task manager REST API', 'nodejs', 20, 'Build a multi-user task manager API: registration/login with JWT cookies, CRUD for tasks, ownership checks, validation, and at least 10 automated tests. Publish it in a public GitHub repository with a README.'),
       L('Docker basics', 'docker', 'Docker Get Started', 'https://docs.docker.com/get-started/', 6)],
      [P('Deploy your API to a cloud host', 'docker', 'Docker docs', 'https://docs.docker.com/', 6),
       B('Capstone: production-ready API', 'nodejs', 25, 'Extend your project with pagination, rate limiting, centralised error handling, environment config and a deployed demo. Document endpoints in the README.'),
       C('Check: REST & API design', 'rest-api')]
    ]
  },
  {
    slug: 'frontend-react-developer', title: 'Frontend React Developer', category: 'Frontend', demandLevel: 'HIGH',
    summary: 'Build fast, accessible user interfaces with HTML, CSS, JavaScript and React.',
    outlook5Yr: 'See the official employment projections linked in sources (U.S. BLS Occupational Outlook Handbook).',
    entryLevelNote: 'Junior roles usually expect a portfolio of responsive, accessible interfaces and comfortable JavaScript.',
    regionalDemand: { northAmerica: 78, europe: 68, mena: 50, southAsia: 62, remote: 72 },
    jobDescriptionSummary: 'Frontend developers turn designs into responsive interfaces, manage client state, consume APIs and ensure accessibility and performance.',
    coreTechTags: ['HTML', 'CSS', 'JavaScript', 'React', 'TypeScript', 'Git'],
    sources: [
      { name: 'U.S. BLS - Web Developers and Digital Designers', url: 'https://www.bls.gov/ooh/computer-and-information-technology/web-developers-and-digital-designers.htm' },
      { name: 'roadmap.sh - React', url: 'https://roadmap.sh/react' }
    ],
    phases: [
      [L('HTML & CSS essentials', 'html-css', 'MDN Learn Web Development', 'https://developer.mozilla.org/en-US/docs/Learn_web_development', 20),
       L('JavaScript fundamentals', 'javascript', 'MDN: JavaScript', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting', 20),
       L('Git & GitHub basics', 'git', 'Git documentation', 'https://git-scm.com/doc', 6),
       C('Check: JavaScript basics', 'javascript')],
      [L('React fundamentals', 'react', 'React: Learn', 'https://react.dev/learn', 15),
       L('State, effects & data fetching', 'react', 'React: Managing State', 'https://react.dev/learn/managing-state', 10),
       C('Check: React concepts', 'react')],
      [L('TypeScript for React', 'typescript', 'TypeScript Handbook', 'https://www.typescriptlang.org/docs/handbook/intro.html', 10),
       B('Build: Responsive dashboard app', 'react', 20, 'Build a responsive React app that fetches data from a public API, supports search/filter, handles loading and error states, and is keyboard accessible. Publish it in a public GitHub repository.'),
       P('Practice: accessibility audit', 'html-css', 'web.dev Learn Accessibility', 'https://web.dev/learn/accessibility', 5)],
      [P('Deploy your app', 'git', 'Git documentation', 'https://git-scm.com/doc', 3),
       B('Capstone: portfolio site', 'react', 20, 'Create a portfolio with 3 case studies of your projects, a contact form and strong Lighthouse accessibility/performance scores.'),
       C('Check: interview readiness (React)', 'react')]
    ]
  },
  {
    slug: 'data-analyst', title: 'Data Analyst', category: 'Data', demandLevel: 'HIGH',
    summary: 'Collect, clean and analyse data to answer business questions and communicate insights.',
    outlook5Yr: 'See the official employment projections linked in sources (U.S. BLS Occupational Outlook Handbook).',
    entryLevelNote: 'Junior roles usually expect strong SQL, spreadsheet or Python skills and a portfolio of analyses.',
    regionalDemand: { northAmerica: 75, europe: 70, mena: 55, southAsia: 68, remote: 60 },
    jobDescriptionSummary: 'Data analysts query databases, clean datasets, run statistical analysis, build visualisations and present findings to stakeholders.',
    coreTechTags: ['SQL', 'Python', 'pandas', 'Statistics', 'Data Visualization'],
    sources: [
      { name: 'U.S. BLS - Data Scientists', url: 'https://www.bls.gov/ooh/math/data-scientists.htm' },
      { name: 'roadmap.sh - Data Analyst', url: 'https://roadmap.sh/data-analyst' }
    ],
    phases: [
      [L('Statistics fundamentals', 'statistics', 'Khan Academy Statistics', 'https://www.khanacademy.org/math/statistics-probability', 15),
       L('SQL fundamentals', 'sql', 'SQLBolt', 'https://sqlbolt.com/', 10),
       L('Python basics', 'python', 'Python Tutorial', 'https://docs.python.org/3/tutorial/', 15),
       C('Check: SQL basics', 'sql')],
      [L('Data analysis with pandas', 'pandas', 'pandas Getting Started', 'https://pandas.pydata.org/docs/getting_started/index.html', 12),
       P('Practice: clean a messy dataset', 'pandas', 'pandas User Guide', 'https://pandas.pydata.org/docs/user_guide/index.html', 8),
       L('Data visualisation with Matplotlib', 'data-viz', 'Matplotlib docs', 'https://matplotlib.org/stable/users/index.html', 8),
       C('Check: statistics concepts', 'statistics')],
      [P('Practice: SQL joins and aggregations', 'sql', 'SQLBolt', 'https://sqlbolt.com/', 8),
       B('Build: End-to-end analysis project', 'pandas', 20, 'Pick a public dataset, clean it, analyse it with SQL and pandas, visualise 4+ findings and write a short report. Publish the notebook in a public GitHub repository.'),
       P('Practice: tell a story with charts', 'data-viz', 'Matplotlib docs', 'https://matplotlib.org/stable/users/index.html', 5)],
      [P('Prepare your portfolio README', 'python', 'Python Tutorial', 'https://docs.python.org/3/tutorial/', 4),
       B('Capstone: business-question analysis', 'sql', 25, 'Answer a realistic business question with a reproducible analysis and a one-page executive summary.'),
       C('Check: Python & data', 'python')]
    ]
  },
  {
    slug: 'ai-ml-engineer', title: 'AI/ML Engineer', category: 'AI/ML', demandLevel: 'HIGH',
    summary: 'Design, train, evaluate and deploy machine-learning models.',
    outlook5Yr: 'See the official employment projections linked in sources (U.S. BLS Occupational Outlook Handbook).',
    entryLevelNote: 'Junior roles usually expect solid Python, statistics, and projects that show model evaluation, not only model training.',
    regionalDemand: { northAmerica: 82, europe: 68, mena: 45, southAsia: 62, remote: 65 },
    jobDescriptionSummary: 'ML engineers prepare data, train and evaluate models, and ship them as reliable services.',
    coreTechTags: ['Python', 'pandas', 'scikit-learn', 'Machine Learning', 'Deep Learning', 'Statistics'],
    sources: [
      { name: 'U.S. BLS - Data Scientists', url: 'https://www.bls.gov/ooh/math/data-scientists.htm' },
      { name: 'roadmap.sh - AI & Data Scientist', url: 'https://roadmap.sh/ai-data-scientist' }
    ],
    phases: [
      [L('Python basics', 'python', 'Python Tutorial', 'https://docs.python.org/3/tutorial/', 15),
       L('Statistics fundamentals', 'statistics', 'Khan Academy Statistics', 'https://www.khanacademy.org/math/statistics-probability', 15),
       L('Data handling with pandas', 'pandas', 'pandas Getting Started', 'https://pandas.pydata.org/docs/getting_started/index.html', 10),
       C('Check: Python basics', 'python')],
      [L('Supervised learning with scikit-learn', 'machine-learning', 'scikit-learn User Guide', 'https://scikit-learn.org/stable/user_guide.html', 15),
       P('Practice: model evaluation & validation', 'machine-learning', 'scikit-learn model selection', 'https://scikit-learn.org/stable/model_selection.html', 8),
       C('Check: ML fundamentals', 'machine-learning')],
      [L('Deep learning with PyTorch', 'deep-learning', 'PyTorch Tutorials', 'https://pytorch.org/tutorials/', 20),
       B('Build: Tabular prediction project', 'machine-learning', 20, 'Train and compare at least 3 models on a public dataset with proper train/validation/test splits and error analysis. Publish code and a results write-up in a public GitHub repository.'),
       P('Practice: data visualisation of results', 'data-viz', 'Matplotlib docs', 'https://matplotlib.org/stable/users/index.html', 4)],
      [P('Package a model as a simple API', 'python', 'Python Tutorial', 'https://docs.python.org/3/tutorial/', 8),
       B('Capstone: end-to-end ML project', 'machine-learning', 30, 'Deliver a reproducible project: data prep, model, evaluation, and a documented inference script or API.'),
       C('Check: ML interview readiness', 'machine-learning')]
    ]
  }
].map((r) => ({ ...r, dataDisclosure: DISCLOSURE, phases: r.phases.map((items, n) => ({
  title: PH(n), description: DESC[n], requiresGithubRepo: n >= 2, items
})) }));
