/**
 * Profanity Filter Service
 * Detects inappropriate language and content
 */

export interface ProfanityCheckResult {
    hasProfanity: boolean;
    detectedWords: string[];
    positions: Array<{ word: string; index: number }>;
}

// List of inappropriate words/phrases for children's content
const PROFANITY_LIST = [
    'damn', 'hell', 'crap', 'stupid', 'idiot', 'dumb',
    'shut up', 'hate', 'kill', 'die', 'death',
    // Add more as needed
];

// Sensitive topics that may not be age-appropriate
const SENSITIVE_TOPICS = [
    'violence', 'blood', 'weapon', 'gun', 'knife',
    'scary', 'nightmare', 'monster',
    'alcohol', 'drug', 'cigarette', 'smoke',
];

const profanityPatterns = PROFANITY_LIST.map(word => new RegExp(`\\b${word}\\b`, 'g'));
const topicPatterns = SENSITIVE_TOPICS.map(word => new RegExp(`\\b${word}\\b`));
const anyTerm = new RegExp(`\\b(?:${[...PROFANITY_LIST, ...SENSITIVE_TOPICS].join('|')})\\b`);

export class ProfanityFilter {
    // Most submissions have no hits. Avoid scanning them once per dictionary entry.
    scan(lowerText: string) {
        if (!anyTerm.test(lowerText)) {
            return {
                profanityResult: { hasProfanity: false, detectedWords: [], positions: [] },
                sensitiveTopics: [],
            };
        }
        return {
            profanityResult: this.checkProfanity(lowerText),
            sensitiveTopics: this.checkSensitiveTopics(lowerText),
        };
    }

    checkProfanity(text: string): ProfanityCheckResult {
        const lowerText = text.toLowerCase();
        const detectedWords: string[] = [];
        const positions: ProfanityCheckResult['positions'] = [];
        for (let i = 0; i < profanityPatterns.length; i++) {
            const pattern = profanityPatterns[i];
            const word = PROFANITY_LIST[i];
            let match = pattern.exec(lowerText);
            if (match) detectedWords.push(word);
            while (match) {
                positions.push({ word, index: match.index });
                match = pattern.exec(lowerText);
            }
        }
        return { hasProfanity: detectedWords.length > 0, detectedWords, positions };
    }

    checkSensitiveTopics(text: string): string[] {
        const lowerText = text.toLowerCase();
        return SENSITIVE_TOPICS.filter((_, i) => topicPatterns[i].test(lowerText));
    }

    /**
     * Get severity score (0-1, where 1 is most severe)
     */
    getSeverityScore(profanityResult: ProfanityCheckResult, sensitiveTopics: string[]): number {
        const profanityWeight = 0.7;
        const topicWeight = 0.3;

        const profanityScore = Math.min(profanityResult.detectedWords.length / 5, 1);
        const topicScore = Math.min(sensitiveTopics.length / 3, 1);

        return profanityWeight * profanityScore + topicWeight * topicScore;
    }
}

export const profanityFilter = new ProfanityFilter();
