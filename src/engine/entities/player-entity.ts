import {
  EntityKind,
  EquipmentSlot,
  GearItem,
  INVENTORY_TOTAL_SLOTS,
  InventorySlot,
  ItemType,
  WeaponType,
} from "../types";
import { GameEntity } from "./game-entity";
import { RNG } from "../utils/rng";

/**
 * Represents the player
 */
export class PlayerEntity extends GameEntity {
  /** Entity type identifier */
  public readonly kind = EntityKind.PLAYER;

  /** Current ammunition in equipped weapon */
  public ammo: number;

  /** Ammunition in reserve (not in weapon) */
  public ammoReserve: number;

  /** Number of grenades carried */
  public grenades: number;

  /** Current health points */
  public hp: number;

  /** Maximum health points */
  public hpMax: number;

  /** Persisted distance of an unbroken fall through stacked holes. */
  public fallDistance?: number;

  /** Whether the player is currently resting and recovering health */
  public resting: boolean;

  /** Simulation tick at which the next resting heal should occur */
  public restNextHealTick?: number;

  /** Public multiplayer name, stamped by the authoritative server */
  public displayName?: string;

  /** Number of keycards held */
  public keys: number;

  /** Number of land mines carried */
  public landMines: number;

  /** Whether the player has found and installed the CTDM device */
  public hasCTDM: boolean;

  /** Whether CTDM is currently active (can be toggled by player) */
  public ctdmEnabled: boolean;

  /** Whether the player has found the Matter Manipulator tool */
  public hasMatterManipulator: boolean;

  /** Whether the Matter Manipulator is currently active (toggled by player) */
  public matterManipulatorActive: boolean;

  /** Player score (accumulated through gameplay) */
  public score: number;

  /** Vision range in tiles */
  public sight: number;

  /** Currently equipped weapon type */
  public weapon: WeaponType;

  /** Inventory slots (36 total: 0–11 = hot bar, 12–35 = extended) */
  public wateringCanWater?: number;
  public inventorySlots: InventorySlot[];

  /** Index (0–11) of the selected hot-bar slot */
  public selectedBarSlot: number;

  /** Counts for miscellaneous stackable items (coins, bones, rocks, ...). */
  public itemCounts: Partial<Record<ItemType, number>>;

  /** Flat damage reduction from armor. */
  public armor: number;

  /** Gear worn in the dedicated equipment slots. */
  public equipment: Partial<Record<EquipmentSlot, GearItem>> = {};

  /** Laser weapon charge (drains per shot, refilled by power cells). */
  public laserCharge: number;
  public laserChargeMax: number;

  /** Panic-button charge (consumed on warp, refilled by power cells). */
  public panicCharge: number;
  public panicChargeMax: number;

  /** Whether this death has already converted the player's inventory to drops. */
  public inventoryDroppedOnDeath: boolean = false;

  /** While `sim.nowTick < slowUntilTick`, the player moves at reduced speed. */
  public slowUntilTick?: number;

  constructor(gridX: number, gridY: number) {
    super(gridX, gridY);

    this.ammo = 0;
    this.ammoReserve = 0;
    this.grenades = 0; // no grenades/mines at the start
    this.hp = 20;
    this.hpMax = 20;
    this.resting = false;
    this.keys = 0;
    this.landMines = 0;
    this.hasCTDM = false;
    this.ctdmEnabled = false;
    this.hasMatterManipulator = false;
    this.matterManipulatorActive = false;
    this.nextActTick = 0;
    this.score = 0;
    this.sight = 9;
    this.weapon = WeaponType.PISTOL;

    this.itemCounts = {};
    this.armor = 0;
    this.laserCharge = 0;
    this.laserChargeMax = 100;
    this.panicCharge = 0;
    this.panicChargeMax = 100;

    this.inventorySlots = Array.from({ length: INVENTORY_TOTAL_SLOTS }, () => ({
      type: null,
    }));
    this.selectedBarSlot = 0;

    this.applyStarterLoadout();
  }

  /**
   * Starter kit: a butcher knife and a black pill always, plus exactly one
   * primary firearm — either a Gyrojet pistol with ammo, or a half-charged
   * laser pistol with no ammo (50/50). No grenades or land mines.
   */
  private applyStarterLoadout(): void {
    const startWithLaser = RNG.chance(0.5);

    if (startWithLaser) {
      this.weapon = WeaponType.LASER;
      this.ammo = 0;
      this.ammoReserve = 0;
      this.laserCharge = Math.floor(this.laserChargeMax * 0.5);
      this.inventorySlots[0] = { type: ItemType.LASER_PISTOL };
      this.inventorySlots[1] = { type: ItemType.BUTCHER_KNIFE };
      this.inventorySlots[2] = { type: ItemType.BLACK_PILL };
    } else {
      this.weapon = WeaponType.PISTOL;
      this.ammo = 12;
      this.ammoReserve = 24;
      this.laserCharge = 0;
      this.inventorySlots[0] = { type: ItemType.PISTOL };
      this.inventorySlots[1] = { type: ItemType.AMMO };
      this.inventorySlots[2] = { type: ItemType.BUTCHER_KNIFE };
      this.inventorySlots[3] = { type: ItemType.BLACK_PILL };
    }

    this.selectedBarSlot = 0;
  }

  /** Equip the surface gardening kit on a new game or multiplayer join. */
  public equipGardeningKit(): void {
    this.inventorySlots[4] = { type: ItemType.HOE };
    this.inventorySlots[5] = { type: ItemType.WATERING_CAN };
    this.inventorySlots[6] = { type: ItemType.CORN_SEED };
    this.inventorySlots[7] = { type: ItemType.POTATO_SEED };
    this.itemCounts[ItemType.CORN_SEED] = 3;
    this.itemCounts[ItemType.POTATO_SEED] = 3;
  }

  /**
   * Reset death-lost equipment and resources while preserving progression
   * qualities and the two non-droppable core devices.
   */
  public resetForRespawn(): void {
    const id = this.id;
    const displayName = this.displayName;
    const hpMax = this.hpMax;
    const sight = this.sight;
    const score = this.score;
    const laserChargeMax = this.laserChargeMax;
    const panicChargeMax = this.panicChargeMax;
    const hasCTDM = this.hasCTDM;
    const hasMatterManipulator = this.hasMatterManipulator;

    const starter = new PlayerEntity(0, 0);
    Object.assign(this, starter);

    this.id = id;
    this.displayName = displayName;
    this.hpMax = hpMax;
    this.hp = hpMax;
    this.sight = sight;
    this.score = score;
    this.laserChargeMax = laserChargeMax;
    this.panicChargeMax = panicChargeMax;
    this.hasCTDM = hasCTDM;
    this.hasMatterManipulator = hasMatterManipulator;
    this.ctdmEnabled = false;
    this.matterManipulatorActive = false;
    this.inventoryDroppedOnDeath = false;
    this.fallDistance = undefined;
    this.wateringCanWater = undefined;

    const addCoreDevice = (type: ItemType): void => {
      if (this.inventorySlots.some((slot) => slot.type === type)) return;
      const empty = this.inventorySlots.find((slot) => slot.type === null);
      if (empty) empty.type = type;
    };

    if (this.hasCTDM) addCoreDevice(ItemType.CTDM);
    if (this.hasMatterManipulator) {
      addCoreDevice(ItemType.MATTER_MANIPULATOR);
    }
  }
}
