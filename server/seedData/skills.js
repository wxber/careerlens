// slug -> [name, category]
export const SKILLS = {
  javascript: ['JavaScript', 'Frontend'], git: ['Git & GitHub', 'DevOps'], 'rest-api': ['HTTP & REST APIs', 'Backend'],
  nodejs: ['Node.js', 'Backend'], express: ['Express.js', 'Backend'], mongodb: ['MongoDB', 'Database'],
  'auth-security': ['Authentication & Security', 'Backend'], testing: ['Automated Testing', 'Backend'], docker: ['Docker', 'DevOps'],
  'html-css': ['HTML & CSS', 'Frontend'], react: ['React', 'Frontend'], typescript: ['TypeScript', 'Frontend'],
  sql: ['SQL', 'Database'], python: ['Python', 'Data'], statistics: ['Statistics', 'Data'], pandas: ['pandas', 'Data'],
  'data-viz': ['Data Visualization', 'Data'], 'machine-learning': ['Machine Learning', 'AI/ML'], 'deep-learning': ['Deep Learning', 'AI/ML']
};

// Knowledge-check question bank (answers are graded on the server only)
export const QUIZZES = {
  javascript: [
    { question: 'What does typeof null return in JavaScript?', options: ["'null'", "'object'", "'undefined'", "'number'"], correctIndex: 1 },
    { question: 'Which keyword declares a block-scoped variable that can be reassigned?', options: ['var', 'let', 'const', 'function'], correctIndex: 1 }
  ],
  'rest-api': [
    { question: 'Which HTTP status code means a resource was created?', options: ['200', '201', '204', '301'], correctIndex: 1 },
    { question: 'Which status code is the standard response for a missing or invalid login?', options: ['401', '403', '404', '500'], correctIndex: 0 },
    { question: 'Which method is defined as idempotent and replaces a resource?', options: ['POST', 'PUT', 'CONNECT', 'TRACE'], correctIndex: 1 }
  ],
  nodejs: [
    { question: 'In Express, what must a middleware call to pass control to the next handler?', options: ['next()', 'return()', 'res.end()', 'done()'], correctIndex: 0 },
    { question: 'Which module system does import/export syntax belong to?', options: ['CommonJS', 'ES Modules', 'AMD', 'UMD'], correctIndex: 1 },
    { question: 'Where should passwords be hashed?', options: ['In the browser only', 'On the server before storing', 'In the URL', 'They should not be hashed'], correctIndex: 1 }
  ],
  sql: [
    { question: 'Which clause filters rows after GROUP BY aggregation?', options: ['WHERE', 'HAVING', 'ORDER BY', 'LIMIT'], correctIndex: 1 },
    { question: 'Which JOIN returns only rows that match in both tables?', options: ['LEFT JOIN', 'INNER JOIN', 'FULL OUTER JOIN', 'CROSS JOIN'], correctIndex: 1 }
  ],
  python: [
    { question: 'Which built-in Python type is immutable?', options: ['list', 'dict', 'tuple', 'set'], correctIndex: 2 },
    { question: 'What does len([1, 2, 3]) return?', options: ['2', '3', '4', 'It raises an error'], correctIndex: 1 }
  ],
  react: [
    { question: 'Which hook stores local component state?', options: ['useEffect', 'useState', 'useMemo', 'useRef'], correctIndex: 1 },
    { question: 'What is the key prop used for in a rendered list?', options: ['Styling', 'Identifying items between re-renders', 'Encrypting data', 'Binding events'], correctIndex: 1 }
  ],
  'machine-learning': [
    { question: 'What is overfitting?', options: ['Good on training data but poor on unseen data', 'A model that is too simple', 'Training that ends too fast', 'Data that is too clean'], correctIndex: 0 },
    { question: 'Why split data into training and test sets?', options: ['To train faster', 'To estimate performance on unseen data', 'To remove features', 'To avoid labelling data'], correctIndex: 1 }
  ],
  statistics: [
    { question: 'Which measure is least affected by extreme outliers?', options: ['Mean', 'Median', 'Range', 'Variance'], correctIndex: 1 },
    { question: 'A p-value is best described as...', options: ['The probability the hypothesis is true', 'The probability of data this extreme if the null hypothesis were true', 'The effect size', 'The sample size'], correctIndex: 1 }
  ]
};
