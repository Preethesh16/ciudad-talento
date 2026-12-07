const fieldNames = ['name', 'education', 'experience', 'skills', 'interests', 'goal'];

const resumeHeadings = {
  education: /^(?:education|academic background|academic qualifications|qualifications|academics)\b/i,
  experience: /^(?:work experience|professional experience|relevant experience|experience|employment history|internships?|projects?|work history)\b/i,
  skills: /^(?:technical skills|core skills|skills|technologies|tech stack|competencies)\b/i,
  interests: /^(?:areas of interest|interests|activities|hobbies)\b/i,
  goal: /^(?:career objective|career goals?|objective|goals?|target role|desired role)\b/i,
};

const headingPattern = /^(.{1,45}?)(?:\s*:\s*(.*))?$/;
const ignoredHeading = /^(?:contact|summary|profile|certifications?|awards?|languages|achievements?|references?|links|publications|volunteering|declaration)$/i;
const knownSkills = [
  'Angular', 'React', 'Vue', 'Svelte', 'Next.js', 'Node.js', 'TypeScript', 'JavaScript', 'Python', 'Java', 'Kotlin',
  'Swift', 'C++', 'C#', 'Go', 'Rust', 'PHP', 'Ruby', 'HTML', 'CSS', 'SQL', 'PostgreSQL', 'MySQL', 'SQLite', 'MongoDB',
  'Redis', 'Firebase', 'Supabase', 'FastAPI', 'Django', 'Flask', 'Spring Boot', 'Express', 'REST APIs', 'GraphQL',
  'Git', 'Linux', 'Docker', 'Kubernetes', 'AWS', 'Azure', 'GCP', 'CI/CD', 'Pandas', 'NumPy', 'Power BI', 'Tableau',
  'Excel', 'Data Analytics', 'Data Engineering', 'Machine Learning', 'Computer Vision', 'NLP', 'Generative AI',
  'LLMs', 'RAG', 'PyTorch', 'TensorFlow', 'Figma', 'UI/UX', 'Product Design', 'Product Management', 'Sales',
  'Digital Marketing', 'Customer Success', 'Robotics', 'Embedded Systems', 'IoT', 'Cybersecurity',
];

const aliases = {
  'artificial intelligence': ['ai'],
  'machine learning': ['ml'],
  'generative ai': ['genai', 'gen ai'],
  'data analytics': ['analytics', 'data analysis'],
  'software engineering': ['software development', 'software developer', 'software engineer'],
  'web development': ['web developer', 'frontend', 'front-end', 'full stack', 'full-stack'],
  'frontend': ['front-end', 'front end'],
  'backend': ['back-end', 'back end'],
  'full stack': ['full-stack', 'fullstack'],
  'javascript': ['js', 'ecmascript'],
  'typescript': ['ts'],
  'react': ['reactjs', 'react.js'],
  'angular': ['angularjs', 'angular.js'],
  'node.js': ['nodejs', 'node js'],
  'rest apis': ['rest api', 'restful api', 'restful apis'],
  'postgresql': ['postgres'],
  'product design': ['user experience design', 'ui/ux', 'ux design', 'ui design'],
  'ui/ux': ['ui ux', 'ux/ui', 'ui design', 'ux design'],
  'iot': ['internet of things'],
  'llms': ['llm', 'large language model', 'large language models'],
  'rag': ['retrieval-augmented generation', 'retrieval augmented generation'],
};

const roleSignals = [
  ['Frontend engineering', ['React', 'Angular', 'Vue', 'Svelte', 'JavaScript', 'TypeScript', 'frontend']],
  ['Backend engineering', ['Python', 'Java', 'Node.js', 'Go', 'FastAPI', 'Django', 'SQL', 'backend', 'REST APIs']],
  ['Data and analytics', ['data analytics', 'data engineering', 'Python', 'Pandas', 'SQL', 'Tableau', 'Power BI', 'Excel']],
  ['AI and machine learning', ['machine learning', 'generative AI', 'LLMs', 'RAG', 'PyTorch', 'TensorFlow', 'NLP']],
  ['Product and design', ['product design', 'product management', 'UI/UX', 'Figma']],
  ['Embedded and IoT engineering', ['IoT', 'robotics', 'embedded systems']],
  ['Business and growth', ['sales', 'digital marketing', 'customer success']],
];

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalize(value) {
  return cleanText(value).toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ');
}

function matchingTerms(value) {
  const term = normalize(value);
  if (!term) return [];
  const related = Object.entries(aliases).find(([key, variants]) => key === term || variants.includes(term));
  return related ? [related[0], ...related[1]] : [term];
}

function containsTerm(text, term) {
  const target = normalize(text);
  return matchingTerms(term).some((variant) => {
    const pattern = new RegExp(`(?:^|[^a-z0-9+#])${escapeRegex(variant)}(?=$|[^a-z0-9+#])`, 'i');
    return pattern.test(target);
  });
}

function uniqueItems(values) {
  const seen = new Set();
  return values.map(cleanText).filter((value) => {
    const key = normalize(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function listItems(value) {
  return uniqueItems(cleanText(value).split(/[,;\n|•]+/).map((item) => item.replace(/^\s*[-–—]\s+/, '')));
}

function resumeHeading(line) {
  const match = headingPattern.exec(line);
  if (!match) return null;
  const [, title, inline = ''] = match;
  if (ignoredHeading.test(title.trim())) return { field: '', inline };
  const field = Object.entries(resumeHeadings).find(([, pattern]) => {
    const candidate = title.trim();
    return candidate.match(pattern)?.[0].length === candidate.length;
  })?.[0];
  return field ? { field, inline } : null;
}

function getName(lines) {
  return lines.slice(0, 5).find((line) => {
    if (resumeHeading(line) || /\b(?:resume|curriculum vitae|cv|developer|engineer|student|analyst|designer|specialist)\b/i.test(line)) return false;
    const words = line.split(/\s+/);
    return words.length >= 2 && words.length <= 5 && words.every((word) => /^[\p{L}][\p{L}'’.-]*$/u.test(word));
  }) || '';
}

export function parseResumeText(text) {
  const profile = Object.fromEntries(fieldNames.map((field) => [field, '']));
  const rawText = cleanText(text).slice(0, 60000);
  if (!rawText) return profile;

  const lines = rawText.split(/\r?\n/).map((line) => line.replace(/^\s*[•●▪]\s*/, '').trim()).filter(Boolean);
  const sections = Object.fromEntries(fieldNames.map((field) => [field, []]));
  const unlabeled = [];
  profile.name = getName(lines);
  let current = '';

  for (const line of lines) {
    const heading = resumeHeading(line);
    if (heading) {
      current = heading.field;
      if (current && heading.inline) sections[current].push(heading.inline);
      continue;
    }
    if (current) sections[current].push(line);
    else unlabeled.push(line);
  }

  if (!sections.education.length) {
    sections.education = lines.filter((line) => /\b(university|college|bachelor(?:'s)?|master(?:'s)?|b\.?(?:tech|sc|com)|m\.?(?:tech|sc|ba))\b/i.test(line)).slice(0, 3);
  }
  if (!sections.experience.length) {
    sections.experience = lines.filter((line) => /\b(intern|engineer|developer|analyst|designer)\b.*(?:\bat\b|\b20\d{2}\b)/i.test(line)).slice(0, 5);
  }

  profile.education = sections.education.join('\n');
  profile.experience = sections.experience.join('\n');
  const skillsEvidence = [...sections.skills, ...sections.experience, ...unlabeled].join('\n');
  profile.skills = uniqueItems([
    ...listItems(sections.skills.join('\n')),
    ...knownSkills.filter((skill) => skill === 'Go' ? /\b(?:Golang|Go)\b/.test(skillsEvidence) : containsTerm(skillsEvidence, skill)),
  ]).join(', ');
  profile.interests = listItems(sections.interests.join('\n')).join(', ');
  profile.goal = sections.goal.join(' ');
  return profile;
}

function bestRole(profile, matchedTags) {
  const goal = cleanText(profile.goal);
  if (goal) return goal.length > 85 ? `${goal.slice(0, 82).trim()}…` : goal;

  const matches = roleSignals.map(([role, signals]) => ({
    role,
    count: signals.filter((signal) => matchedTags.some((tag) => containsTerm(tag, signal))).length,
  }));
  matches.sort((first, second) => second.count - first.count);
  return matches[0].count > 0 ? matches[0].role : 'Explore company roles';
}

function findSharedTags(startup, fields) {
  const tags = Array.isArray(startup.tags) ? uniqueItems(startup.tags) : [];
  return tags.filter((tag) => fields.some((field) => containsTerm(field, tag)));
}

export function rankStartups(profile = {}, startups = []) {
  const skills = cleanText(profile.skills);
  const interests = cleanText(profile.interests);
  const goal = cleanText(profile.goal);
  const experience = cleanText(profile.experience);
  const education = cleanText(profile.education);

  return startups.map((startup) => {
    const matchedSkills = findSharedTags(startup, [skills, experience]);
    const secondaryMatches = findSharedTags(startup, [interests, goal, education]);
    const matchedTags = uniqueItems([...matchedSkills, ...secondaryMatches]);
    const reasons = [];
    if (matchedSkills.length) {
      reasons.push(`Your skills or experience overlap with ${startup.name} on ${matchedSkills.join(', ')}.`);
    }
    const distinctInterests = secondaryMatches.filter((tag) => !matchedSkills.includes(tag));
    if (distinctInterests.length) {
      reasons.push(`Your goals, education, or interests overlap with ${distinctInterests.join(', ')}.`);
    }
    if (!reasons.length) reasons.push(`No profile overlap has been identified for ${startup.name} yet.`);

    return {
      startup,
      score: matchedSkills.length * 3 + distinctInterests.length * 2,
      reasons,
      matchedTags,
      roleFit: bestRole(profile, matchedTags),
    };
  }).sort((first, second) => second.score - first.score);
}

export function draftOutreach(profile = {}, match) {
  if (!match?.startup) return { subject: '', body: '' };

  const { startup, matchedTags = [] } = match;
  const name = cleanText(profile.name);
  const education = cleanText(profile.education).split('\n')[0];
  const founder = cleanText(startup.founder).split(/\s+/)[0];
  const skills = cleanText(profile.skills);
  const experience = cleanText(profile.experience);
  const workOverlap = matchedTags.find((tag) => containsTerm(skills, tag) || containsTerm(experience, tag));
  const focus = workOverlap || matchedTags[0];
  let context = `I came across ${startup.name} while exploring startups working in ${startup.sector || 'your field'}.`;
  if (focus) {
    const isInterest = containsTerm(profile.interests, focus) || containsTerm(profile.goal, focus);
    const connection = isInterest && !workOverlap ? `I'm interested in ${focus}` : `My background includes ${focus}`;
    context = `${connection}, and I noticed that it is relevant to ${startup.name}.`;
  }
  const intro = [name ? `I'm ${name}.` : '', context, education && education.length <= 110 ? `My education includes ${education.replace(/[.!?]$/, '')}.` : ''].filter(Boolean).join(' ');
  const ask = "Would you be open to a short conversation about your team and the kinds of experience you look for when hiring?";
  return {
    subject: focus ? `${focus} and the team at ${startup.name}` : `Quick question about ${startup.name}`,
    body: [`Hi ${founder || 'there'},`, '', intro, '', ask, '', 'Thanks,', name || '[Your name]'].join('\n'),
  };
}

export function profileBreakdown(profile = {}) {
  return [
    { label: 'Education', value: uniqueItems(cleanText(profile.education).split('\n')).length },
    { label: 'Experience', value: uniqueItems(cleanText(profile.experience).split('\n')).length },
    { label: 'Skills', value: listItems(profile.skills).length },
    { label: 'Interests', value: listItems(profile.interests).length },
  ];
}
