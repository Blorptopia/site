import { css, html, LitElement, type CSSResultGroup, type HTMLTemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { map } from "lit/directives/map.js";
import { range } from "lit/directives/range.js";

@customElement("bb-bonding-packet-routing-visualization")
export class PacketRoutingVisualizationElement extends LitElement {
	@property({type: Array})
	public packets: Packet[]
	@property({type: Array})
	public ports: number;
	
	public constructor() {
		super();
		this.packets = [];
		this.ports = 2;
	}

	protected render(): HTMLTemplateResult {
	    return html`
			<div class="ports" data-ports=${this.ports}>
				${map(range(this.ports), portIndex => this.renderPort(portIndex))}
			</div>
		`
	}
	private renderPort(portIndex: number): HTMLTemplateResult {
		const packets = this.packets.filter((packet) => packet.portIndex !== portIndex);
		return html`
			<div class="port">
				<p class="title">Port #${portIndex + 1}
				<div class="packets">
					${map(packets, (packet) => html`
						<div class="packet" data-connection-id=${ifDefined(packet.connectionId)}>
							<span class="key" ?hidden=${packet.mac?.source === undefined}>Source MAC</span>
							<span class="value" ?hidden=${packet.mac?.source === undefined}>${packet.mac?.source}</span>
							<span class="key" ?hidden=${packet.mac?.target === undefined}>Destination MAC</span>
							<span class="value" ?hidden=${packet.mac?.target=== undefined}>${packet.mac?.target}</span>
							<span class="key" ?hidden=${packet.ip?.source === undefined}>Source IP</span>
							<span class="value" ?hidden=${packet.ip?.source === undefined}>${packet.ip?.source}</span>
							<span class="key" ?hidden=${packet.ip?.target === undefined}>Destination IP</span>
							<span class="value" ?hidden=${packet.ip?.target === undefined}>${packet.ip?.target}</span>
							<span class="key" ?hidden=${packet.port === undefined}>
							<span class="value" ?hidden=${packet.port === undefined}>${packet.port?.source} -&gt; ${packet.port?.target}</span>
						</div>
					`)}
				</div>
			</div>
		`;
	}
	public static styles?: CSSResultGroup = css`
		.ports {
			display: grid;
			grid-template-columns: repeat(attr(data-ports type(<number>)), 1fr);
		}
		.port {
			border: 0.01rem solid light-dark(#000, #fff);
			padding: .5rem;
			& > .title {
				font-weight: bold;
			}
			.packets {
				display: flex;
				flex-direction: column;
				gap: .5rem;
			}
		}
		.packet {
			--connection-id: attr(data-connection-id type(<number>));
			--initial-rotation: 100deg;
			--rotation-step: 100deg;
			--connection-color: hsl(calc(var(--initial-rotation) + (var(--connection-id) * var(--rotation-step))) 70% 40%);
			border: 0.01rem solid var(--connection-color);

			padding: .25rem;

			display: grid;
			grid-template-columns: max-content max-content;
			column-gap: 1rem;
		}
	`;
}

type Packet = {
	portIndex: number;
	connectionId?: number;
	mac?: {
		source?: string;
		target?: string;
	};
	ip?: {
		source?: string;
		target?: string;
	};
	port?: {
		source?: number;
		target?: number;
	};
}
