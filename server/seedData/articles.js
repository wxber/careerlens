// Editorial reading list. Summaries/verdicts are written by CareerLens editors; links point to the original sources.
const A = (title, sourceName, sourceUrl, targetRoleSlug, verdict, verdictReason, summary, keyTakeaways, readTimeMinutes) =>
  ({ title, sourceName, sourceUrl, targetRoleSlug, verdict, verdictReason, summary, keyTakeaways, readTimeMinutes, isPublished: true });

export const ARTICLES = [
  A('Introduction to Node.js', 'Node.js', 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs', 'backend-nodejs-developer', 'READ',
    'Official, short and the right first stop before touching Express.', 'Explains what the Node.js runtime is, its single-threaded event-driven model and how it differs from browser JavaScript.',
    ['Node.js runs JavaScript outside the browser', 'I/O is non-blocking and event-driven'], 8),
  A('Data Modeling in MongoDB', 'MongoDB Docs', 'https://www.mongodb.com/docs/manual/data-modeling/', 'backend-nodejs-developer', 'READ',
    'Schema design choices (embedding vs referencing) shape every query you write.', 'Official guidance on designing document schemas, embedding versus references and common patterns.',
    ['Model data around how it is queried', 'Embed for one-to-few, reference for large or shared data'], 15),
  A('OWASP Top Ten', 'OWASP', 'https://owasp.org/www-project-top-ten/', 'backend-nodejs-developer', 'READ',
    'Every backend developer should know these categories of web security risk.', 'Awareness document listing the most critical web application security risks.',
    ['Know the categories: access control, injection, cryptographic failures', 'Use it as a security review checklist'], 12),
  A('Thinking in React', 'React Docs', 'https://react.dev/learn/thinking-in-react', 'frontend-react-developer', 'READ',
    'Teaches the mental model for breaking a UI into components and state.', 'A guided walkthrough of turning a design into components, deciding where state lives and adding data flow.',
    ['Break the UI into a component hierarchy', 'Keep the minimal representation of state'], 15),
  A('Learn Performance', 'web.dev', 'https://web.dev/learn/performance', 'frontend-react-developer', 'SKIM',
    'Valuable later; skim the headings now and return once you have a real app.', 'A course covering metrics, loading, images and JavaScript performance for the web.',
    ['Measure before optimising', 'Core Web Vitals describe user-perceived performance'], 30),
  A('Machine Learning Crash Course', 'Google for Developers', 'https://developers.google.com/machine-learning/crash-course', 'ai-ml-engineer', 'READ',
    'A structured, free introduction to core ML concepts.', 'Google\'s self-paced course covering fundamentals of machine learning with exercises.',
    ['Understand features, labels and loss', 'Evaluate on data the model has not seen'], 60),
  A('10 minutes to pandas', 'pandas Docs', 'https://pandas.pydata.org/docs/user_guide/10min.html', 'data-analyst', 'READ',
    'Fastest way to see the core pandas operations in one place.', 'A short tour of pandas data structures, selection, grouping and basic I/O.',
    ['DataFrame is the core structure', 'Group-by operations summarise data'], 12),
  A('The Twelve-Factor App', '12factor.net', 'https://12factor.net/', '', 'SKIM',
    'Good principles for deployable services, but read selectively as a beginner.', 'A methodology of twelve principles for building portable, scalable software-as-a-service apps.',
    ['Keep config in the environment', 'Treat backing services as attached resources'], 20),
  A('The Practical Test Pyramid', 'martinfowler.com', 'https://martinfowler.com/articles/practical-test-pyramid.html', '', 'READ',
    'Clear guidance on what to test at which level - a skill hiring managers value.', 'Explains unit, integration and end-to-end tests and how to balance them.',
    ['Many fast unit tests, fewer slow end-to-end tests', 'Test behaviour, not implementation'], 30),
  A('Stack Overflow Developer Survey', 'Stack Overflow', 'https://survey.stackoverflow.co/', '', 'SKIM',
    'Useful context on tools and trends, but self-reported and not a hiring forecast.', 'Annual survey of developers about technologies, work and learning habits.',
    ['Self-reported data - treat as context, not truth', 'Check methodology before citing numbers'], 15)
];
