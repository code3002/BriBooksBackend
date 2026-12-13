import { AgeGroup } from '@bribooks/shared';
import { profanityFilter, ProfanityCheckResult } from './profanityFilter';

export interface SafetyCheckResult {
    isSafe: boolean;
    score: number; // 0-1, where 1 is completely safe
    issues: string[];
    recommendations?: string;
    profanityCheck?: ProfanityCheckResult;
}

export interface BatchSafetyCheckItem {
    text: string;
    ageGroup: AgeGroup;
}

export class SafetyService {

    /**
     * Comprehensive content safety check
     */
    async checkContentSafety(text: string, ageGroup: AgeGroup): Promise<SafetyCheckResult> {
        const issues: string[] = [];

        // 1. Check for profanity
        const lowerText = text.toLowerCase();
        const { profanityResult, sensitiveTopics } = profanityFilter.scan(lowerText);
        if (profanityResult.hasProfanity) {
            issues.push(`Inappropriate language detected: ${profanityResult.detectedWords.join(', ')}`);
        }

        // 2. Check for sensitive topics
        if (sensitiveTopics.length > 0) {
            issues.push(`Sensitive topics found: ${sensitiveTopics.join(', ')}`);
        }

        // 3. Calculate base safety score
        const severityScore = profanityFilter.getSeverityScore(profanityResult, sensitiveTopics);
        let safetyScore = 1 - severityScore;

        // 4. Check age appropriateness
        const ageIssues = this.checkAgeAppropriateness(lowerText, ageGroup);
        if (ageIssues.length > 0) {
            issues.push(...ageIssues);
            safetyScore *= 0.8; // Reduce score for age-inappropriate content
        }

        // 5. Determine if content is safe
        const isSafe = safetyScore >= 0.7 && issues.length === 0;

        return {
            isSafe,
            score: Math.max(0, Math.min(1, safetyScore)),
            issues,
            recommendations: this.getRecommendations(issues, ageGroup),
            profanityCheck: profanityResult,
        };
    }

    /**
     * Check age appropriateness
     */
    private checkAgeAppropriateness(lowerText: string, ageGroup: AgeGroup): string[] {
        const issues: string[] = [];

        // Age-specific checks
        if (ageGroup === AgeGroup.TODDLER || ageGroup === AgeGroup.PRESCHOOL) {
            // Very young children - strictest checks
            if (lowerText.includes('scary') || lowerText.includes('afraid')) {
                issues.push('Content may be too scary for toddlers/preschoolers');
            }
            // split(' ').length > 200 iff there are at least 200 literal spaces.
            let offset = -1;
            for (let i = 0; i < 200; i++) {
                offset = lowerText.indexOf(' ', offset + 1);
                if (offset < 0) break;
            }
            if (offset >= 0) {
                issues.push('Content may be too long for this age group');
            }
        }

        if (ageGroup === AgeGroup.TODDLER) {
            // Check for complex words (more than 3 syllables)
            if (this.hasComplexLanguage(lowerText)) {
                issues.push('Language may be too complex for toddlers');
            }
        }

        return issues;
    }

    private hasComplexLanguage(text: string): boolean {
        const words = /\b[a-z]{9,}\b/g;
        let count = 0;
        let match;
        while ((match = words.exec(text))) {
            let groups = 0;
            let previousVowel = false;
            for (const char of match[0]) {
                const vowel = 'aeiouy'.includes(char);
                if (vowel && !previousVowel && ++groups === 4) {
                    if (++count > 5) return true;
                    break;
                }
                previousVowel = vowel;
            }
        }
        return false;
    }

    /**
     * Get recommendations for improving content
     */
    private getRecommendations(issues: string[], ageGroup: AgeGroup): string {
        if (issues.length === 0) {
            return 'Content appears safe and age-appropriate!';
        }

        const recommendations: string[] = [];

        if (issues.some(i => i.includes('Inappropriate language'))) {
            recommendations.push('Remove or replace inappropriate words with child-friendly alternatives');
        }

        if (issues.some(i => i.includes('Sensitive topics'))) {
            recommendations.push('Consider removing or softening sensitive topics for children\'s content');
        }

        if (issues.some(i => i.includes('too scary'))) {
            recommendations.push('Use gentler language and avoid frightening scenarios');
        }

        if (issues.some(i => i.includes('too complex'))) {
            recommendations.push(`Simplify language for ${ageGroup} age group`);
        }

        return recommendations.join('. ');
    }

    /**
     * Batch check multiple content items
     */
    async batchCheckContent(items: BatchSafetyCheckItem[]): Promise<SafetyCheckResult[]> {
        const results: SafetyCheckResult[] = [];

        for (const item of items) {
            const result = await this.checkContentSafety(item.text, item.ageGroup);
            results.push(result);
        }

        return results;
    }

    /**
     * Check only for profanity (quick check)
     */
    checkProfanityOnly(text: string): ProfanityCheckResult {
        return profanityFilter.checkProfanity(text);
    }
}

export const safetyService = new SafetyService();
