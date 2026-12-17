/**
 * Ticket #1 — result views (leaderboard / pinned "#1" chip / mobile "Parameters & Top N" button)
 * handle 3–5 items and never say "Top 3" when another count was chosen.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import Home from '@/app/page';
import { AgentStorageService } from '@/lib/agent/agent-storage-service';
import { UniversalAgentDefinition } from '@/lib/agent/universal-agent-schema';

const mockAgent: UniversalAgentDefinition = {
  id: 'agent_count_test',
  name: 'Count Test Advisor',
  category: 'Cycling',
  icon: '',
  version: '1.0.0',
  createdAt: '2026-09-25T10:00:00Z',
  description: 'Helps you choose the perfect cycling shoes',
  systemPrompt: 'You are a cycling shoe expert.',
  questions: [
    {
      id: 'discipline',
      step: 1,
      title: 'Riding Discipline',
      component: 'chips',
      options: [{ label: 'Road Cycling', value: 'road' }],
      defaultValue: 'road',
      promptForgeTemplate: '- **Discipline:** {value}',
    },
  ],
};

const PRODUCTS = ['Alpha Racer', 'Bravo Climber', 'Charlie Sprint', 'Delta Endurance', 'Echo Gravel', 'Foxtrot Tour', 'Golf Track'];

function seedWizardResult(itemCount: number, recommendationCount: number) {
  localStorage.setItem(
    'bairight_agent_wizard_states',
    JSON.stringify({
      [mockAgent.id]: {
        answers: { discipline: 'road', recommendationCount },
        result: {
          summaryAssessment: 'Stubbed result',
          recommendations: PRODUCTS.slice(0, itemCount).map((name, i) => {
            const [brand, model] = name.split(' ');
            return {
              id: `p-${i}`,
              brand,
              model,
              matchScore: 98 - i,
              reasoning: `Reason ${i + 1}`,
              pros: [`Pro ${i + 1}`],
              cons: [`Warning ${i + 1}`],
            };
          }),
          contraindicationsOrCaveats: [],
        },
        isCompleted: true,
      },
    })
  );
}

async function openChatWithAgent() {
  render(<Home />);
  const agentCard = (await screen.findAllByText('Count Test Advisor'))[0];
  fireEvent.click(agentCard);
  const chatTabBtn = screen.getByRole('button', { name: /Diskuse s agentem|Agent Discussion/i });
  fireEvent.click(chatTabBtn);
  const agentBtn = (await screen.findAllByText('Count Test Advisor'))[0];
  fireEvent.click(agentBtn);
}

describe('Ticket #1: result views handle 3–5 recommendations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('bairight_locale', 'cs');
    AgentStorageService.saveAgent(mockAgent);
    localStorage.setItem('bairight_api_keys', JSON.stringify({ google_gemini: 'test-valid-key' }));
  });

  it('AC-8: with 5 stubbed items the leaderboard shows all 5 entries and no label says "Top 3"', async () => {
    seedWizardResult(5, 5);
    await openChatWithAgent();

    await waitFor(() => {
      for (const name of PRODUCTS.slice(0, 5)) {
        expect(screen.getAllByText(new RegExp(name, 'i')).length).toBeGreaterThan(0);
      }
    });
    expect(screen.queryAllByText(/top\s*3\b/i)).toHaveLength(0);
    // the "#1" pinned chip still points to the first item
    expect(screen.getAllByText(/#1/).length).toBeGreaterThan(0);
  });

  it('AC-8: with 4 stubbed items the leaderboard shows 4 entries and no "Top 3" label (English)', async () => {
    localStorage.setItem('bairight_locale', 'en');
    document.cookie = 'bairight_locale=en; path=/';
    seedWizardResult(4, 4);
    await openChatWithAgent();

    await waitFor(() => {
      for (const name of PRODUCTS.slice(0, 4)) {
        expect(screen.getAllByText(new RegExp(name, 'i')).length).toBeGreaterThan(0);
      }
    });
    expect(screen.queryAllByText(/top\s*3\b/i)).toHaveLength(0);
    document.cookie = 'bairight_locale=cs; path=/';
  });

  it('AC-9: with fewer items than requested the leaderboard shows them as they are, without padding', async () => {
    seedWizardResult(2, 5);
    await openChatWithAgent();

    await waitFor(() => {
      expect(screen.getAllByText(/Alpha Racer/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Bravo Climber/i).length).toBeGreaterThan(0);
    });
    expect(screen.queryAllByText(/Charlie Sprint/i)).toHaveLength(0);
    expect(screen.queryAllByText(/^#3$/)).toHaveLength(0);
    expect(screen.queryAllByText(/top\s*3\b/i)).toHaveLength(0);
  });

  it('AC-10: with more items than requested the leaderboard shows what came back and nothing breaks', async () => {
    seedWizardResult(7, 4);
    await openChatWithAgent();

    await waitFor(() => {
      for (const name of PRODUCTS) {
        expect(screen.getAllByText(new RegExp(name, 'i')).length).toBeGreaterThan(0);
      }
    });
    expect(screen.queryAllByText(/top\s*3\b/i)).toHaveLength(0);
  });
});
