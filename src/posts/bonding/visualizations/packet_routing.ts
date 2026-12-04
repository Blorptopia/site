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
							<span ?hidden=${packet.mac === undefined}>MAC: <span class="value">${packet.mac?.source}</span> -&gt; <span class="value">${packet.mac?.target}</span></span>
							<span ?hidden=${packet.ip === undefined}>IP: <span class="value">${packet.ip?.source}</span> -&gt; <span class="value">${packet.ip?.target}</span></span>
							<span ?hidden=${packet.port === undefined}>Port: <span class="value">${packet.port?.source}</span> -&gt; <span class="value">${packet.port?.target}</span></span>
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

			display: flex;
			flex-direction: column;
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
