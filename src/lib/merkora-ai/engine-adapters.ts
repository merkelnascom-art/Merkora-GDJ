import {
  getNextDiagnosticQuestion,
  type DiagnosticSession,
  type DiagnosticQuestion,
  type ProjectUnderstanding,
} from "@/lib/merkora-core/project-diagnostic";
import {
  getNextProductDefinitionQuestion,
  type ProductDefinitionSession,
  type ProductDefinitionQuestion,
} from "@/lib/merkora-core/product-definition";
import {
  buildSolutionProposal,
  type SolutionProposal,
} from "@/lib/merkora-core/solution-proposal";
import type { SolutionProductProfile } from "@/lib/merkora-core/solution-catalog";
import {
  buildScreenSevenVisualModel,
  type ScreenSevenPalette,
  type ScreenSevenVisualModel,
} from "@/lib/merkora-core/screen-seven-visual";
import {
  buildWorkspacePlan,
  type WorkspacePlan,
} from "@/lib/merkora-core/screen-seven";
import {
  buildProjectQuoteScope,
  type ProjectQuoteScope,
} from "@/lib/merkora-core/project-quote-scope";
import {
  evaluateQuoteWithRegistry,
  type ManagedTariffRule,
  type RegistryQuoteEvaluation,
} from "@/lib/merkora-core/tariff-registry";
import {
  evaluateFactoryHandoff,
  type FactoryHandoffInput,
  type FactoryHandoffResult,
} from "@/lib/merkora-core/factory-handoff-orchestration";

export type MerkoraEngineCommand =
  | {
      type: "diagnostic_next_question";
      dossier: ProjectUnderstanding;
      session: DiagnosticSession;
    }
  | {
      type: "definition_next_question";
      dossier: ProjectUnderstanding;
      session: ProductDefinitionSession;
    }
  | {
      type: "solution_proposal";
      dossier: ProjectUnderstanding;
      definition: ProductDefinitionSession;
      profile?: SolutionProductProfile;
    }
  | {
      type: "visual_model";
      proposal: SolutionProposal;
      plan: WorkspacePlan;
      palette: ScreenSevenPalette;
    }
  | {
      type: "project_quote_preview";
      proposal: SolutionProposal;
      plan: WorkspacePlan;
      tariffRules: readonly ManagedTariffRule[];
      quoteId: string;
      onDate: string;
      createdAt?: string;
    }
  | {
      type: "factory_readiness";
      input: FactoryHandoffInput;
    };

export interface ProjectQuotePreview {
  scope: ProjectQuoteScope;
  evaluation: RegistryQuoteEvaluation;
}

/**
 * Dispatches a typed MerKora AI request to the existing deterministic engine.
 * It prepares questions, proposals and previews; it does not persist, publish,
 * charge, dispatch, or deploy anything.
 */
export function executeMerkoraEngineCommand(
  command: Extract<MerkoraEngineCommand, { type: "diagnostic_next_question" }>,
): DiagnosticQuestion | null;
export function executeMerkoraEngineCommand(
  command: Extract<MerkoraEngineCommand, { type: "definition_next_question" }>,
): ProductDefinitionQuestion | null;
export function executeMerkoraEngineCommand(
  command: Extract<MerkoraEngineCommand, { type: "solution_proposal" }>,
): SolutionProposal;
export function executeMerkoraEngineCommand(
  command: Extract<MerkoraEngineCommand, { type: "visual_model" }>,
): ScreenSevenVisualModel;
export function executeMerkoraEngineCommand(
  command: Extract<MerkoraEngineCommand, { type: "project_quote_preview" }>,
): ProjectQuotePreview;
export function executeMerkoraEngineCommand(
  command: Extract<MerkoraEngineCommand, { type: "factory_readiness" }>,
): FactoryHandoffResult;
export function executeMerkoraEngineCommand(
  command: MerkoraEngineCommand,
): DiagnosticQuestion | ProductDefinitionQuestion | SolutionProposal | ScreenSevenVisualModel | ProjectQuotePreview | FactoryHandoffResult | null;
export function executeMerkoraEngineCommand(
  command: MerkoraEngineCommand,
):
  | DiagnosticQuestion
  | ProductDefinitionQuestion
  | SolutionProposal
  | ScreenSevenVisualModel
  | ProjectQuotePreview
  | FactoryHandoffResult
  | null {
  switch (command.type) {
    case "diagnostic_next_question":
      return getNextDiagnosticQuestion(command.dossier, command.session);

    case "definition_next_question":
      return getNextProductDefinitionQuestion(command.dossier, command.session);

    case "solution_proposal":
      return buildSolutionProposal(command.dossier, command.definition, command.profile);

    case "visual_model":
      return buildScreenSevenVisualModel(command.proposal, command.plan, command.palette);

    case "project_quote_preview": {
      const scope = buildProjectQuoteScope({
        proposal: command.proposal,
        plan: command.plan,
        tariffRules: command.tariffRules,
      });
      const tariffVersion = command.tariffRules.length > 0
        ? String(Math.max(...command.tariffRules.map((rule) => rule.version)))
        : "unavailable";
      const evaluation = evaluateQuoteWithRegistry({
        quoteId: command.quoteId,
        journey: "drt",
        commercialMode: "packaged_product",
        tariffVersion,
        items: scope.items,
        tariffRules: command.tariffRules,
        onDate: command.onDate,
        ...(command.createdAt ? { createdAt: command.createdAt } : {}),
      });
      return { scope, evaluation };
    }

    case "factory_readiness":
      return evaluateFactoryHandoff(command.input);

    default: {
      const exhaustive: never = command;
      return exhaustive;
    }
  }
}

/** Helper for a consistent role plan when a product profile is already approved. */
export function createWorkspacePlanForProfile(profile: SolutionProductProfile): WorkspacePlan {
  return buildWorkspacePlan(profile);
}
