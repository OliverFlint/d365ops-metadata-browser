import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsdl } from "@/metadata/csdl/parseCsdl";
import type { Diagnostic, EntitySetMetadata, EntityTypeMetadata, MetadataGraph, OperationMetadata } from "@/metadata/model";

function fixture(name: string): string {
    return readFileSync(resolve(process.cwd(), "tests", "fixtures", "csdl", name), "utf8");
}

function hasDiagnostic(diagnostics: Diagnostic[], code: string): boolean {
    return diagnostics.some((diagnostic) => diagnostic.code === code);
}

function entityType(graph: MetadataGraph, qualifiedName: string): EntityTypeMetadata {
    const type = graph.entityTypes.find((candidate) => candidate.qualifiedName === qualifiedName);
    if (!type) throw new Error(`Missing entity type ${qualifiedName}`);
    return type;
}

function entitySet(graph: MetadataGraph, name: string): EntitySetMetadata {
    const set = graph.entitySets.find((candidate) => candidate.name === name);
    if (!set) throw new Error(`Missing entity set ${name}`);
    return set;
}

describe("parseCsdl - reduced F&O sample", () => {
    const { graph, diagnostics } = parseCsdl(fixture("sample-metadata.xml"));

    it("parses the namespace and object kinds", () => {
        expect(graph.namespaces).toEqual(["Microsoft.Dynamics.DataEntities"]);
        expect(graph.entityTypes.map((type) => type.name).sort()).toEqual(["CustomerGroup", "CustomerV3", "SystemNotification"]);
        expect(graph.entitySets.map((set) => set.name).sort()).toEqual(["CustomerGroups", "CustomersV3", "SystemNotifications"]);
        expect(graph.enumTypes.map((type) => type.name)).toEqual(["NoYes"]);
        expect(graph.complexTypes.map((type) => type.name)).toEqual(["LogisticsAddress"]);
        expect(graph.operations.map((operation) => operation.name).sort()).toEqual(["FindCustomer", "GetInstalledModules"]);
        expect(diagnostics).toEqual([]);
    });

    it("parses composite keys, facets and nullability", () => {
        const customer = entityType(graph, "Microsoft.Dynamics.DataEntities.CustomerV3");
        expect(customer.declaredKeys).toEqual(["dataAreaId", "CustomerAccount"]);
        expect(customer.effectiveKeys).toEqual(["dataAreaId", "CustomerAccount"]);
        const dataAreaId = customer.properties.find((property) => property.name === "dataAreaId");
        expect(dataAreaId?.nullable).toBe(false);
        expect(dataAreaId?.maxLength).toBe(4);
        const creditLimit = customer.properties.find((property) => property.name === "CreditLimit");
        expect(creditLimit?.precision).toBe(32);
        expect(creditLimit?.scale).toBe("variable");
    });

    it("parses entity sets and navigation bindings", () => {
        const customers = entitySet(graph, "CustomersV3");
        expect(customers.containerName).toBe("Default");
        expect(customers.entityType).toBe("Microsoft.Dynamics.DataEntities.CustomerV3");
        expect(customers.relativeEndpoint).toBe("CustomersV3");
        expect(customers.navigationBindings).toEqual([{ path: "CustomerGroup", target: "CustomerGroups" }]);
    });

    it("parses bound operations with binding parameters and overload keys", () => {
        const action = graph.operations.find((operation) => operation.name === "GetInstalledModules") as OperationMetadata;
        expect(action.kind).toBe("action");
        expect(action.isBound).toBe(true);
        expect(action.bindingType?.qualifiedName).toBe("Microsoft.Dynamics.DataEntities.SystemNotification");
        expect(action.bindingType?.isCollection).toBe(true);
        expect(action.parameters[0].bindingType?.qualifiedName).toBe("Microsoft.Dynamics.DataEntities.SystemNotification");
        expect(action.returnType).toEqual({ qualifiedName: "Edm.String", isCollection: true });
        expect(action.overloadKey).toBe("(Collection(Microsoft.Dynamics.DataEntities.SystemNotification))");
    });
});

describe("parseCsdl - multiple namespaces and aliases", () => {
    const { graph, diagnostics } = parseCsdl(fixture("multi-namespace.xml"));

    it("records namespaces and resolves schema/reference aliases", () => {
        expect(graph.namespaces).toEqual(["Contoso.Sales", "Contoso.Common"]);
        expect(graph.aliases.S).toBe("Contoso.Sales");
        expect(graph.aliases.Ext).toBe("External.Vocab");
    });

    it("resolves alias-qualified references to full names", () => {
        const contact = entityType(graph, "Contoso.Sales.Contact");
        const customer = contact.navigationProperties.find((navigation) => navigation.name === "Customer");
        expect(customer?.target).toEqual({ qualifiedName: "Contoso.Sales.Customer", isCollection: false });
        const retail = entityType(graph, "Contoso.Sales.RetailCustomer");
        expect(retail.baseType).toBe("Contoso.Sales.Customer");
    });

    it("keeps entity sets and entity types distinct even when names overlap", () => {
        expect(entitySet(graph, "Customers").entityType).toBe("Contoso.Sales.Customer");
        expect(entityType(graph, "Contoso.Sales.Customer").name).toBe("Customer");
        expect(graph.entitySets).toHaveLength(3);
    });

    it("does not resolve external references over the network", () => {
        expect(hasDiagnostic(diagnostics, "csdl-external-reference-not-resolved")).toBe(true);
    });
});

describe("parseCsdl - inheritance and keys", () => {
    const { graph } = parseCsdl(fixture("multi-namespace.xml"));

    it("merges inherited keys and marks inherited provenance", () => {
        const retail = entityType(graph, "Contoso.Sales.RetailCustomer");
        expect(retail.declaredKeys).toEqual([]);
        expect(retail.effectiveKeys).toEqual(["CompanyId", "AccountId"]);
        const companyId = retail.properties.find((property) => property.name === "CompanyId");
        expect(companyId?.declaredIn).toBe("Contoso.Sales.Customer");
        expect(companyId?.provenance.some((entry) => entry.inherited)).toBe(true);
        const loyaltyTier = retail.properties.find((property) => property.name === "LoyaltyTier");
        expect(loyaltyTier?.declaredIn).toBe("Contoso.Sales.RetailCustomer");
        expect(loyaltyTier?.provenance.some((entry) => entry.inherited)).toBeFalsy();
    });

    it("keeps abstract on the base type", () => {
        expect(entityType(graph, "Contoso.Sales.Customer").abstract).toBe(true);
    });
});

describe("parseCsdl - complex, collection and enum types", () => {
    const { graph } = parseCsdl(fixture("multi-namespace.xml"));

    it("parses complex type properties with facets", () => {
        const money = graph.complexTypes.find((type) => type.qualifiedName === "Contoso.Sales.Money");
        const amount = money?.properties.find((property) => property.name === "Amount");
        expect(amount?.precision).toBe(19);
        expect(amount?.scale).toBe(2);
        const currency = money?.properties.find((property) => property.name === "Currency");
        expect(currency?.maxLength).toBe(3);
    });

    it("parses complex and collection property types", () => {
        const customer = entityType(graph, "Contoso.Sales.Customer");
        expect(customer.properties.find((property) => property.name === "Address")?.type).toEqual({
            qualifiedName: "Contoso.Common.Address",
            isCollection: false,
        });
        expect(customer.navigationProperties.find((navigation) => navigation.name === "Contacts")?.target).toEqual({
            qualifiedName: "Contoso.Sales.Contact",
            isCollection: true,
        });
    });

    it("parses enum underlying type, flags and members", () => {
        const tier = graph.enumTypes.find((type) => type.qualifiedName === "Contoso.Sales.LoyaltyTier");
        expect(tier?.underlyingType).toBe("Edm.Int32");
        expect(tier?.isFlags).toBe(true);
        expect(tier?.members).toEqual([
            expect.objectContaining({ name: "None", value: 0 }),
            expect.objectContaining({ name: "Gold", value: 1 }),
        ]);
    });
});

describe("parseCsdl - operations, overloads and navigation", () => {
    const { graph } = parseCsdl(fixture("multi-namespace.xml"));

    it("distinguishes overloads of the same operation name", () => {
        const resets = graph.operations.filter((operation) => operation.name === "Reset");
        expect(resets).toHaveLength(2);
        expect(new Set(resets.map((operation) => operation.id)).size).toBe(2);
        const single = resets.find((operation) => operation.overloadKey === "(Contoso.Sales.Customer,Edm.String)");
        expect(single?.bindingType).toEqual({ qualifiedName: "Contoso.Sales.Customer", isCollection: false });
        expect(single?.parameters[1].nullable).toBe(false);
    });

    it("parses unbound composable functions with return types", () => {
        const fn = graph.operations.find((operation) => operation.name === "TopCustomers") as OperationMetadata;
        expect(fn.kind).toBe("function");
        expect(fn.isBound).toBe(false);
        expect(fn.isComposable).toBe(true);
        expect(fn.bindingType).toBeUndefined();
        expect(fn.returnType).toEqual({ qualifiedName: "Contoso.Sales.Customer", isCollection: true });
    });

    it("parses navigation partner and referential constraints", () => {
        const customer = entityType(graph, "Contoso.Sales.Customer");
        const contacts = customer.navigationProperties.find((navigation) => navigation.name === "Contacts");
        expect(contacts?.partner).toBe("Customer");
        expect(contacts?.referentialConstraints).toEqual([{ property: "CompanyId", referencedProperty: "CompanyId" }]);
    });
});

describe("parseCsdl - annotations", () => {
    const { graph, diagnostics } = parseCsdl(fixture("multi-namespace.xml"));

    it("preserves recognised annotations and flags unknown ones", () => {
        const customer = entityType(graph, "Contoso.Sales.Customer");
        const description = customer.annotations.find((annotation) => annotation.term === "Org.OData.Core.V1.Description");
        expect(description?.kind).toBe("term");
        expect(description?.value).toBe("A sales customer.");
        const flag = customer.annotations.find((annotation) => annotation.term === "Contoso.Custom.V1.Flag");
        expect(flag?.kind).toBe("unknown");
        expect(flag?.value).toBe("true");
        expect(diagnostics.filter((diagnostic) => diagnostic.code === "csdl-unknown-annotation").map((diagnostic) => diagnostic.detail)).toContain(
            "Contoso.Custom.V1.Flag",
        );
    });

    it("attaches targeted annotation groups to the matching object", () => {
        const contact = entityType(graph, "Contoso.Sales.Contact");
        expect(contact.annotations.some((annotation) => annotation.value === "A contact.")).toBe(true);
    });
});

describe("parseCsdl - diagnostics and safety", () => {
    it("reports unresolved references without dropping unaffected objects", () => {
        const { graph, diagnostics } = parseCsdl(fixture("multi-namespace.xml"));
        expect(hasDiagnostic(diagnostics, "csdl-unresolved-reference")).toBe(true);
        const unresolved = diagnostics.find((diagnostic) => diagnostic.code === "csdl-unresolved-reference");
        expect(unresolved?.message).toContain("Contoso.Sales.DoesNotExist");
        expect(entitySet(graph, "Missing").entityType).toBe("Contoso.Sales.DoesNotExist");
        expect(graph.entityTypes.length).toBeGreaterThan(0);
    });

    it("rejects invalid XML with an error and an empty graph", () => {
        const result = parseCsdl(fixture("invalid.xml"));
        expect(hasDiagnostic(result.diagnostics, "csdl-invalid-xml")).toBe(true);
        expect(result.diagnostics.find((diagnostic) => diagnostic.code === "csdl-invalid-xml")?.severity).toBe("error");
        expect(result.graph.entityTypes).toEqual([]);
        expect(result.graph.entitySets).toEqual([]);
    });

    it("rejects DOCTYPE and entity declarations", () => {
        const result = parseCsdl(fixture("doctype.xml"));
        expect(hasDiagnostic(result.diagnostics, "csdl-doctype-rejected")).toBe(true);
        expect(result.graph.entityTypes).toEqual([]);
    });

    it("handles an empty document without throwing", () => {
        const result = parseCsdl("   ");
        expect(hasDiagnostic(result.diagnostics, "csdl-empty-document")).toBe(true);
        expect(result.graph.namespaces).toEqual([]);
    });

    it("never throws for malformed input", () => {
        expect(() => parseCsdl("not xml at all <<<")).not.toThrow();
        expect(() => parseCsdl("<Edmx><DataServices/></Edmx>")).not.toThrow();
    });
});
