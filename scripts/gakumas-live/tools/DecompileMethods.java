// Labels every IL2CPP method from method-map.tsv, then decompiles the methods whose
// "class::method" matches a regex. Args: <method-map.tsv> <regex> <out.c>
//@category GakumasLocalify
import ghidra.app.decompiler.DecompInterface;
import ghidra.app.decompiler.DecompileResults;
import ghidra.app.script.GhidraScript;
import ghidra.program.model.address.Address;
import ghidra.program.model.listing.Function;
import ghidra.program.model.symbol.SourceType;
import ghidra.program.model.symbol.SymbolTable;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.regex.Pattern;

public class DecompileMethods extends GhidraScript {
    @Override
    public void run() throws Exception {
        String[] args = getScriptArgs();
        List<String> lines = Files.readAllLines(Path.of(args[0]), StandardCharsets.UTF_8);
        String expr = args[1].startsWith("@") ? Files.readString(Path.of(args[1].substring(1))).trim() : args[1];
        Pattern filter = Pattern.compile(expr);
        Address base = currentProgram.getImageBase();
        SymbolTable symbols = currentProgram.getSymbolTable();
        Map<Long, String> names = new HashMap<>();
        List<String[]> targets = new ArrayList<>();
        for (String line : lines) {
            if (line.isEmpty() || line.startsWith("rva\t")) continue;
            String[] c = line.split("\t", -1);
            if (c.length < 5) continue;
            long rva = Long.parseLong(c[0].replaceFirst("^0[xX]", ""), 16);
            String full = c[2] + "::" + c[3];
            names.putIfAbsent(rva, full.replaceAll("[^A-Za-z0-9_:.`$<>]", "_"));
            if (filter.matcher(full).find()) targets.add(c);
        }
        for (Map.Entry<Long, String> e : names.entrySet()) {
            try { symbols.createLabel(base.add(e.getKey()), e.getValue().replace("::", "$$"), SourceType.IMPORTED); } catch (Exception ignored) {}
        }
        println("labels " + names.size() + " targets " + targets.size());
        DecompInterface decomp = new DecompInterface();
        decomp.openProgram(currentProgram);
        Set<Long> done = new HashSet<>();
        try (PrintWriter out = new PrintWriter(Files.newBufferedWriter(Path.of(args[2]), StandardCharsets.UTF_8))) {
            for (String[] c : targets) {
                long rva = Long.parseLong(c[0].replaceFirst("^0[xX]", ""), 16);
                if (!done.add(rva)) { out.println("// " + c[2] + "::" + c[3] + " shares " + c[0]); continue; }
                Address a = base.add(rva);
                Function f = getFunctionAt(a);
                if (f == null) { disassemble(a); f = createFunction(a, null); }
                out.println("\n// ===== " + c[2] + "::" + c[3] + "  " + c[4] + "  @" + c[0]);
                if (f == null) { out.println("// (no function)"); continue; }
                // Callees need function objects so the decompiler shows their labels as names.
                DecompileResults r = decomp.decompileFunction(f, 120, monitor);
                out.println(r.decompileCompleted() ? r.getDecompiledFunction().getC() : "// decompile failed: " + r.getErrorMessage());
            }
        }
    }
}
