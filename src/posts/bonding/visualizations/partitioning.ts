import { Buffer } from "buffer/";
import { css, html, LitElement, type CSSResultGroup, type HTMLTemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { map } from "lit/directives/map.js";
import { range } from "lit/directives/range.js";
import { createRef, ref, type Ref } from "lit/directives/ref.js";

const SOURCE_IP = "10.0.0.100";
const GATEWAY_IP = "10.0.0.1";

@customElement("bb-bonding-partitioning-visualization")
export class FailOverVisualizationElement extends LitElement {
	// Props
	@property({type: Number})
	public strategy?: PartitioningLayerStrategy;
	@property({type: Number})
	public ports: number;
	@property({type: Array})
	public targetIps: string[];

	// State
	@state()
	public packets: Packet[];
	@state()
	public connections: Connection[];

	// Attrs
	private textEncoder: TextEncoder;

	public constructor() {
		super();
		this.ports = 2;
		this.targetIps = [];

		this.packets = [];
		this.connections = [];
		
		this.textEncoder = new TextEncoder();

	}
	protected render(): HTMLTemplateResult {
	    return html`
			<div class="ports">
				${map(range(this.ports), (index) => this.renderPort(index))}
			</div>
			<div class="controls">
				<div class="connections">
					${map(this.connections, (connection, connectionIndex) => this.renderConnection(connection, connectionIndex))}
				</div>
				<button
					type="button"
					@click=${async () => {
						const maxSourcePort = 60999;
						const minSourcePort = 32768;

						const sourcePort = Math.floor(Math.random() * (maxSourcePort - minSourcePort)) + minSourcePort;
						const targetIp = this.targetIps[this.connections.length % this.targetIps.length];

						this.connections = this.connections.concat([
							{
								targetIP: targetIp,
								port: {
									source: sourcePort,
									target: 80
								}
							}
						]);

					}}
				>Open connection</button>
				<button
					type="button"
					@click=${() => {
						this.packets = [];
						this.connections = [];
					}}
				>Reset</button>
			</div>
		`;
	}
	private renderPort(portIndex: number): HTMLTemplateResult {
		const packets = Object.entries(this.packets).filter(([_packetIndex, packet]) => packet.portIndex === portIndex);
		return html`
			<div class="port">
				<div class="port-description">
					<span>Port #${portIndex + 1}</span>
				</div>
				<div class="packets">
					${map(packets, ([packetIndex, packet]) => html`
						<div class="packet" data-connection-index=${packet.connectionIndex.toString()}>
							<span>Packet #${packetIndex}</span>
						</div>
					`)}
				</div>
			</div>
		`;
	}
	private renderConnection(connection: Connection, connectionIndex: number): HTMLTemplateResult {
		return html`
			<div class="connection">
				<div class="icon"></div>
				<span class="name">Connection #${connectionIndex}</span>
				<span class="source">${SOURCE_IP}:${connection.port.source}</span>
				<span>-&gt;</span>
				<span class="target">${connection.targetIP}:${connection.port.target}</span>
				<button
					type="button"
					@click=${async () => {
						await this.sendPacket({
							mac: {
								source: await this.getMacForIP(SOURCE_IP),
								target: await this.getMacForIP(connection.targetIP)
							},
							ip: {
								source: SOURCE_IP,
								target: connection.targetIP
							},
							port: connection.port,
							connectionIndex
						});
					}}
				>Send packet</button>
			</div>
		`;
	}
	private async sendPacket(packet: UnroutedPacket): Promise<void> {
		const portIndex = await this.routePacket(packet);
		const routedPacket = {
			...packet,
			portIndex
		} satisfies Packet;
		this.packets = this.packets.concat([routedPacket]);
	}
	private async routePacket(packet: UnroutedPacket): Promise<number> {
		if (this.strategy === undefined) {
			return 0;
		}
		// While the hashing here doesn't match Linux's hashing *exactly*, it is good enough to get across the point.
		if (this.strategy >= 4 && packet.port !== undefined && packet.ip !== undefined) {
			return await this.stringToPortIndex(`${packet.ip.source}-${packet.ip.target}-${packet.port.source}-${packet.port.target}`);
		}
		if (this.strategy >= 3 && packet.ip !== undefined) {
			return await this.stringToPortIndex(`${packet.ip.source}-${packet.ip.target}`);
		}
		if (this.strategy >= 2) {
			return await this.stringToPortIndex(`${packet.mac.source}-${packet.mac.target}`);
		}
		
		console.warn("tried to route packet with an unimplemented strategy");
		return 0;
		
	}
	private async stringToPortIndex(text: string): Promise<number> {
		const encoded = this.textEncoder.encode(text);
		const hash = await crypto.subtle.digest("sha-256", encoded);
		const hashView = new DataView(hash);
		// Note that this breaks if we have more than 256 ports. Too bad!
		const sourceByte = hashView.getUint8(hash.byteLength - 1);
		return sourceByte % this.ports;
	}
	/**
	 * Get a plausible looking MAC-ish for an IP
	 *
	 * Note that this does not set the vendor id nor the local bit.
	 * The important thing for this function is that it looks correct *enough*.
	 *
	 * I am aware of the difference between IP and MAC; however I'm not implementing neighbor discovery/ARP in this visualization.
	 */
	private async getMacForIP(ip: string): Promise<string> {
		// Note: this will emit things that *look* like MAC addresses, but to save time
		// it doesn't enforce the local bit nor the vendor id.
		const encodedIP = this.textEncoder.encode(ip);
		const rawIpHash = await crypto.subtle.digest("sha-256", encodedIP);

		// JS doesn't have a standard for encoding as hex, and I'm not reimplementing it.
		const ipHashBuffer = new Buffer(rawIpHash);
		const ipHash = ipHashBuffer.toString("hex");
		console.log(ipHash);

		return `${ipHash.slice(0, 2)}:${ipHash.slice(2, 4)}:${ipHash.slice(4, 6)}:${ipHash.slice(6, 8)}:${ipHash.slice(8, 10)}:${ipHash.slice(10, 12)}`;
	}
	static styles?: CSSResultGroup = css`
		:host {
			display: flex;
			flex-direction: column;
			gap: .5rem;
		}
		.ports {
			display: grid;
			grid-template-columns: repeat(2, 1fr);
			gap: .5rem;
		}
		.port {
			display: flex;
			flex-direction: column;
			border: 0.01rem solid light-dark(#000, #fff);
			padding: .5rem;
		}
		.packet {
			
		}
		.connections {
			display: grid;
			--columns: 6;
			grid-template-columns: repeat(var(--columns), max-content);
		}
		.connection {
			display: grid;
			grid-column: span var(--columns);
			grid-template-columns: subgrid;
		}
	`;
}

type PartitioningLayerStrategy = 2 | 3 | 4;
type Packet = {
	portIndex: number;
	connectionIndex: number;
	mac: {
		source: string;
		target: string;
	};
	ip?: {
		source: string;
		target: string;
	};
	port?: {
		source: number;
		target: number;
	};
};
type UnroutedPacket = Omit<Packet, "portIndex">;
type Connection = {
	targetIP: string;
	port: {
		source: number;
		target: number
	};
};
