import { badRequest } from "./errors.js";

export type Money = number;

export function assertMoney(value: Money, label: string): void {
  if (!Number.isInteger(value)) {
    throw new Error(`${label} must be an integer minor-unit amount`);
  }

  if (value < 0) {
    throw new Error(`${label} cannot be negative`);
  }
}

export function sumMoney(values: Money[]): Money {
  return values.reduce((total, value) => total + value, 0);
}

export function bankersRound(value: number): number {
  const floor = Math.floor(value);
  const fraction = value - floor;

  if (fraction < 0.5) return floor;
  if (fraction > 0.5) return floor + 1;
  return floor % 2 === 0 ? floor : floor + 1;
}

export function allocateByWeights(total: Money, weights: Money[]): Money[] {
  assertMoney(total, "total");

  for (const [index, weight] of weights.entries()) {
    assertMoney(weight, `weight[${index}]`);
  }

  const weightTotal = sumMoney(weights);
  if (weightTotal === 0) {
    if (total > 0 && weights.length > 0) {
      throw badRequest("ZERO_ALLOCATION_WEIGHTS", "Cannot allocate a positive amount across zero weights");
    }

    return weights.map(() => 0);
  }

  const allocations = weights.map((weight) => bankersRound((total * weight) / weightTotal));
  let drift = total - sumMoney(allocations);

  for (let index = 0; drift !== 0 && index < allocations.length; index += 1) {
    const direction = drift > 0 ? 1 : -1;
    if (allocations[index] + direction >= 0) {
      allocations[index] += direction;
      drift -= direction;
    }
  }

  return allocations;
}
