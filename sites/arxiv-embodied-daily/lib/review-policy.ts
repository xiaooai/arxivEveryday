import policy from "../data/review-policy.json";

const excluded = new RegExp(policy.excluded_pattern, "i");
const robot = new RegExp(policy.robot_pattern, "i");
const focus = new RegExp(policy.focus_pattern, "gi");
const topic = new RegExp(policy.topic_pattern, "gi");

export const reviewInstructions = policy.instructions.join("\n");
export const abstractMaxLength = policy.abstract_max_length;

export function excludedFromDigest(...parts: string[]) {
  return excluded.test(parts.join(" "));
}

export function candidateRelevance(paper: { title: string; abstract: string; subjects: string[] }) {
  if (excludedFromDigest(paper.title, paper.abstract)) return 0;

  const title = paper.title.toLowerCase();
  const abstract = paper.abstract.toLowerCase();
  const focusInTitle = new Set(title.match(focus)).size;
  const focusInAbstract = new Set(abstract.match(focus)).size;
  const topicsInTitle = new Set(title.match(topic)).size;
  const topicsInAbstract = new Set(abstract.match(topic)).size;
  const robotics = paper.subjects.includes("cs.RO");
  const robotInTitle = robot.test(title);
  const robotInAbstract = robot.test(abstract);
  if (!robotics && !robotInTitle && !focusInTitle && !(robotInAbstract && (focusInAbstract || topicsInAbstract))) return 0;

  return 5 * Number(robotics) + 4 * Number(robotInTitle) + 2 * Number(robotInAbstract)
    + 5 * Math.min(focusInTitle, 3) + 2 * Math.min(focusInAbstract, 4)
    + 2 * Math.min(topicsInTitle, 3) + Math.min(topicsInAbstract, 4);
}
